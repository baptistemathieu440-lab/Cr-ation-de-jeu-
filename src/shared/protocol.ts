/** Types partagés client ⇄ serveur. */
export const MAX_PLAYERS = 10;
export const MIN_PLAYERS = 3;

export const COLORS = [
  { id: 'rouge', name: 'Tomate', hex: '#e63946' },
  { id: 'bleu', name: 'Myrtille', hex: '#3a86ff' },
  { id: 'vert', name: 'Petit-pois', hex: '#38b000' },
  { id: 'jaune', name: 'Citron', hex: '#ffd60a' },
  { id: 'orange', name: 'Carotte', hex: '#fb8500' },
  { id: 'rose', name: 'Barbe-à-papa', hex: '#ff70a6' },
  { id: 'violet', name: 'Aubergine', hex: '#8338ec' },
  { id: 'cyan', name: 'Menthe', hex: '#2ec4b6' },
  { id: 'blanc', name: 'Meringue', hex: '#f1f1f1' },
  { id: 'noir', name: 'Réglisse', hex: '#3d3d3d' },
] as const;
export const HATS = ['toque', 'couronne', 'beret', 'casquette', 'fleur', 'aucun'] as const;
export type Hat = (typeof HATS)[number];

export type Role = 'patate' | 'frite';
export type Power = 'bouclier' | 'turbo' | 'flair' | 'radar';
export type KillStyle = 'poele' | 'rouleau' | 'friteuse' | 'enclume';
export const POWER_INFO: Record<Power, { icon: string; name: string; desc: string }> = {
  bouclier: { icon: '🛡️', name: 'Couvercle blindé', desc: 'Bloque la première attaque contre vous. L’agresseur est sonné 3 s.' },
  turbo: { icon: '⚡', name: 'Turbo-purée', desc: 'Course rapide pendant 4 s (recharge 20 s).' },
  flair: { icon: '👃', name: 'Flair de chef', desc: 'Une fois par partie : reniflez un joueur proche pour savoir s’il a éliminé quelqu’un récemment.' },
  radar: { icon: '📡', name: 'Radar à épluchures', desc: 'Voyez tous les joueurs vivants pendant 6 s (recharge 40 s).' },
};
export const KILL_INFO: Record<KillStyle, { icon: string; verb: string }> = {
  poele: { icon: '🍳', verb: 'aplati(e) à la poêle' },
  rouleau: { icon: '🪵', verb: 'écrasé(e) au rouleau à pâtisserie' },
  friteuse: { icon: '🍟', verb: 'plongé(e) dans la friteuse' },
  enclume: { icon: '🪨', verb: 'écrabouillé(e) par une enclume' },
};

export interface Settings {
  map: string;
  impostors: 1 | 2;
  killCooldown: number;
  tasks: number;
}

export interface LobbyPlayer {
  id: string;
  name: string;
  color: number;
  hat: Hat;
  connected: boolean;
  host: boolean;
}
export interface LobbyState {
  code: string;
  hostId: string;
  phase: 'lobby' | 'game';
  settings: Settings;
  players: LobbyPlayer[];
}
export interface ChatMessage {
  id: number;
  from: string; // '' = système
  color: string;
  text: string;
  ghost?: boolean;
}

export interface StartInfo {
  mapId: string;
  role: Role;
  /** coéquipiers Frites (si vous en êtes une) */
  mates: string[];
  tasks: number[];
  power: Power | null;
  training: boolean;
  players: { id: string; name: string; color: number; hat: Hat }[];
}

export interface PView {
  id: string;
  x: number;
  y: number;
  f: number; // regard : -1 gauche, 1 droite
  m: number; // en mouvement 0/1
  g?: 1; // fantôme (envoyé seulement aux fantômes)
  s?: 1; // sonné
}
export interface BodyView {
  id: string; // joueur éliminé
  x: number;
  y: number;
  style: KillStyle;
}
export interface MeetingView {
  caller: string;
  body: string | null; // id du joueur retrouvé, null = cloche
  stage: 'discussion' | 'vote';
  left: number; // secondes restantes de l'étape
  voted: string[]; // qui a voté (pas pour qui)
  myVote: string | null; // id, 'skip' ou null
  alive: string[];
}
export interface EjectView {
  id: string | null; // null = personne
  text: string;
  wasFrite: boolean;
  left: number;
}
export interface MeView {
  x: number;
  y: number;
  tp: number; // compteur de téléportation : le client se recale quand il change
  alive: boolean;
  killCd: number;
  sabCd: number;
  powerCd: number;
  powerOn: number;
  powerUsed: boolean;
  shield: boolean;
  bells: number;
  done: number[];
  stun: number;
}
export interface View {
  t: number;
  phase: 'play' | 'meeting' | 'eject' | 'ended';
  players: PView[];
  bodies: BodyView[];
  bar: number; // tâches 0..1
  lights: boolean; // lumières coupées
  fire: number; // secondes avant la catastrophe (0 = pas d'incendie)
  fixed: string[]; // points de réparation de l'incendie déjà faits
  me: MeView;
  meeting: MeetingView | null;
  eject: EjectView | null;
  alive: string[]; // ids des joueurs vivants (connu de tous : les morts sont annoncés aux réunions)
  dead: string[]; // morts connus de ce joueur
}

export type GameEvent =
  | { k: 'kill'; x: number; y: number; style: KillStyle; victim: string } // vu par les témoins
  | { k: 'blocked'; x: number; y: number }
  | { k: 'meeting'; caller: string; body: string | null }
  | { k: 'sabotage'; kind: 'lumiere' | 'feu' }
  | { k: 'fixed'; kind: 'lumiere' | 'feu' }
  | { k: 'info'; text: string }
  | { k: 'task'; station: number };

export interface EndResult {
  winner: Role;
  reason: string;
  training: boolean;
  players: { id: string; name: string; color: number; hat: Hat; role: Role; alive: boolean; score: number; kills: number; tasks: number }[];
}

export type Action =
  | { t: 'task'; station: number }
  | { t: 'kill'; target: string }
  | { t: 'report'; body: string }
  | { t: 'bell' }
  | { t: 'vent' }
  | { t: 'sabotage'; kind: 'lumiere' | 'feu' }
  | { t: 'fix'; point: string }
  | { t: 'power'; target?: string }
  | { t: 'vote'; target: string };

export function sanitizeName(raw: unknown): string {
  const s = typeof raw === 'string' ? raw : '';
  const clean = s.replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 14);
  return clean || 'Patate';
}
