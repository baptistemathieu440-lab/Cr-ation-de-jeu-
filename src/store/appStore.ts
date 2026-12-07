import { create } from 'zustand';
import type { Profile } from '../game/profile';
import { SAVE_VERSION } from '../game/profile';
import { loadSettings, saveSettings, type Settings } from '../game/settings';
import type { MissionReport } from '../missions/report';
import type { Deployment } from '../sim/Simulation';
import type { Weather } from '../sim/types';
import { audio } from '../audio/AudioEngine';

export type Screen =
  | 'menu' | 'newgame' | 'missions' | 'loading' | 'game' | 'report' | 'career' | 'personnel' | 'fleet' | 'inventory' | 'stats' | 'reports' | 'settings' | 'help';

export interface MissionSetup {
  missionId: string;
  deployment: Deployment;
  weather: Weather;
  seed: number;
}

const SAVE_KEY = 'crisis-command-save-v1';

export function loadProfile(): Profile | null {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw) as Profile;
    if (!p || p.version !== SAVE_VERSION) return null;
    return p;
  } catch {
    return null;
  }
}

export function persistProfile(p: Profile | null) {
  try {
    if (p) localStorage.setItem(SAVE_KEY, JSON.stringify(p));
    else localStorage.removeItem(SAVE_KEY);
  } catch {
    /* quota / navigation privée */
  }
}

interface AppState {
  screen: Screen;
  prevScreen: Screen;
  profile: Profile | null;
  settings: Settings;
  setup: MissionSetup | null;
  report: MissionReport | null;
  viewReport: MissionReport | null;
  go: (s: Screen) => void;
  back: () => void;
  setProfile: (p: Profile | null) => void;
  updateProfile: (fn: (p: Profile) => void) => void;
  setSettings: (s: Partial<Settings>) => void;
  setSetup: (s: MissionSetup | null) => void;
  setReport: (r: MissionReport | null) => void;
  setViewReport: (r: MissionReport | null) => void;
}

export const useApp = create<AppState>((set, get) => ({
  screen: 'menu',
  prevScreen: 'menu',
  profile: loadProfile(),
  settings: loadSettings(),
  setup: null,
  report: null,
  viewReport: null,
  go: (screen) => {
    audio.click();
    set({ prevScreen: get().screen, screen });
  },
  back: () => set({ screen: get().prevScreen === get().screen ? 'menu' : get().prevScreen }),
  setProfile: (p) => {
    persistProfile(p);
    set({ profile: p });
  },
  updateProfile: (fn) => {
    const cur = get().profile;
    if (!cur) return;
    const next = structuredClone(cur);
    fn(next);
    persistProfile(next);
    set({ profile: next });
  },
  setSettings: (s) => {
    const next = { ...get().settings, ...s };
    saveSettings(next);
    audio.setMix({ master: next.master, music: next.music, sfx: next.sfx, ambience: next.ambience });
    audio.voice = next.radioVoice;
    set({ settings: next });
  },
  setSetup: (setup) => set({ setup }),
  setReport: (report) => set({ report }),
  setViewReport: (viewReport) => set({ viewReport }),
}));
