import { create } from 'zustand';
import type { ChatMessage, EndResult, GameEvent, Hat, LobbyState, StartInfo, View } from '../shared/protocol';
import { getMap } from '../shared/map';

export type Screen = 'menu' | 'join' | 'lobby' | 'game' | 'aide';

export interface Prefs {
  name: string;
  color: number;
  hat: Hat;
  volume: number;
  serverUrl: string;
}
export interface Near {
  use: { kind: 'task' | 'bell' | 'vent' | 'fix'; id: number | string; label: string } | null;
  report: string | null;
  kill: string | null;
  sniff: string | null;
}
export interface Toast {
  id: number;
  text: string;
  at: number;
}

const PREFS_KEY = 'coup-de-poele-prefs';
function loadPrefs(): Prefs {
  const def: Prefs = { name: '', color: -1, hat: 'toque', volume: 0.6, serverUrl: '' };
  try {
    return { ...def, ...JSON.parse(localStorage.getItem(PREFS_KEY) ?? '{}') };
  } catch {
    return def;
  }
}

interface State {
  screen: Screen;
  prefs: Prefs;
  myId: string;
  lobby: LobbyState | null;
  chat: ChatMessage[];
  start: StartInfo | null;
  view: View | null;
  result: EndResult | null;
  near: Near;
  task: number | null; // mini-jeu ouvert
  reveal: boolean;
  conn: 'ok' | 'reconnexion' | 'perdue';
  error: string;
  busy: boolean;
  toasts: Toast[];
  showMap: boolean;
  sabMenu: boolean;
  set: (s: Partial<State>) => void;
  go: (s: Screen) => void;
  setPrefs: (p: Partial<Prefs>) => void;
  toast: (text: string) => void;
}

let tid = 1;
export const useStore = create<State>((set, get) => ({
  screen: 'menu',
  prefs: loadPrefs(),
  myId: '',
  lobby: null,
  chat: [],
  start: null,
  view: null,
  result: null,
  near: { use: null, report: null, kill: null, sniff: null },
  task: null,
  reveal: false,
  conn: 'ok',
  error: '',
  busy: false,
  toasts: [],
  showMap: false,
  sabMenu: false,
  set: (s) => set(s),
  go: (screen) => set({ screen, error: '' }),
  setPrefs: (p) => {
    const prefs = { ...get().prefs, ...p };
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
    } catch {
      /* rien */
    }
    set({ prefs });
  },
  toast: (text) => {
    const now = Date.now();
    set({ toasts: [...get().toasts.filter((t) => now - t.at < 6000), { id: tid++, text, at: now }].slice(-4) });
  },
}));

/** événements de jeu reçus avec chaque vue : la scène Phaser s'y abonne */
type EvListener = (e: GameEvent) => void;
export const gameEvents = new Set<EvListener>();
/** vues reçues (pour l'interpolation dans la scène, sans passer par React) */
type ViewListener = (v: View) => void;
export const viewListeners = new Set<ViewListener>();
/** commande de déplacement (clavier + joystick) lue par la scène */
export const input = { jx: 0, jy: 0 };

/** Carte de la partie en cours (fixe pendant toute la partie). */
export const curMap = () => getMap(useStore.getState().start?.mapId ?? 'chateau');
