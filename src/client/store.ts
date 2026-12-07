import { create } from 'zustand';
import type { ChatMessage, GameResult, LobbyState, Snapshot, StartInfo } from '../shared/protocol';
import { loadProgress, saveProgress, type Progress } from './progress';

export type Screen = 'menu' | 'missions' | 'join' | 'lobby' | 'game' | 'settings' | 'classement' | 'succes' | 'aide';

export interface Settings {
  name: string;
  volume: number;
  showNames: boolean;
  serverUrl: string;
  seenHelp: boolean;
}

export interface Toast {
  id: number;
  text: string;
  level: 'info' | 'bon' | 'alerte' | 'drole';
  at: number;
}

const SETTINGS_KEY = 'crisis-command-settings-v2';
function loadSettings(): Settings {
  const def: Settings = { name: '', volume: 0.6, showNames: true, serverUrl: '', seenHelp: false };
  try {
    return { ...def, ...JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}') };
  } catch {
    return def;
  }
}

interface State {
  screen: Screen;
  settings: Settings;
  progress: Progress;
  myId: string;
  mode: 'solo' | 'multi' | null;
  lobby: LobbyState | null;
  chat: ChatMessage[];
  start: StartInfo | null;
  hud: Snapshot | null;
  result: GameResult | null;
  reward: { xp: number; unlocked: string[] } | null;
  conn: 'ok' | 'reconnexion' | 'perdue';
  error: string;
  busy: boolean;
  selSquads: number[];
  selVehicles: number[];
  arrestMode: boolean;
  toasts: Toast[];
  soloPaused: boolean;
  soloSpeed: number;
  go: (s: Screen) => void;
  setSettings: (s: Partial<Settings>) => void;
  setProgress: (p: Progress) => void;
  select: (squads: number[], vehicles: number[], add?: boolean) => void;
  toast: (text: string, level: Toast['level']) => void;
  set: (s: Partial<State>) => void;
}

let toastId = 1;

export const useStore = create<State>((set, get) => ({
  screen: 'menu',
  settings: loadSettings(),
  progress: loadProgress(),
  myId: '',
  mode: null,
  lobby: null,
  chat: [],
  start: null,
  hud: null,
  result: null,
  reward: null,
  conn: 'ok',
  error: '',
  busy: false,
  selSquads: [],
  selVehicles: [],
  arrestMode: false,
  toasts: [],
  soloPaused: false,
  soloSpeed: 1,
  go: (screen) => set({ screen, error: '' }),
  setSettings: (s) => {
    const settings = { ...get().settings, ...s };
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch {
      /* rien */
    }
    set({ settings });
  },
  setProgress: (p) => {
    saveProgress(p);
    set({ progress: p });
  },
  select: (squads, vehicles, add = false) => {
    if (add) {
      const s = get();
      const toggle = (cur: number[], ids: number[]) => {
        const out = new Set(cur);
        for (const id of ids) out.has(id) ? out.delete(id) : out.add(id);
        return [...out];
      };
      set({ selSquads: toggle(s.selSquads, squads), selVehicles: toggle(s.selVehicles, vehicles) });
    } else set({ selSquads: squads, selVehicles: vehicles, arrestMode: false });
  },
  toast: (text, level) => {
    const now = Date.now();
    set({ toasts: [...get().toasts.filter((t) => now - t.at < 7000), { id: toastId++, text, level, at: now }].slice(-4) });
  },
  set: (s) => set(s),
}));
