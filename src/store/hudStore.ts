import { create } from 'zustand';
import type { ActiveEvent, ObjectiveState } from '../missions/director';
import type { LogEntry, Metrics } from '../sim/types';

export interface UnitSummary {
  id: string;
  name: string;
  callsign: string;
  color: string;
  kind: string;
  formation: string;
  posture: string;
  order: string;
  members: number;
  active: number;
  health: number;
  fatigue: number;
  stress: number;
  pressure: number;
  embarked: boolean;
  selected: boolean;
  radioDegraded: boolean;
  gasQualified: boolean;
}

export interface VehicleSummary {
  id: number;
  name: string;
  type: string;
  typeName: string;
  condition: number;
  fuel: number;
  passengers: number;
  detainees: number;
  capacity: number;
  siren: boolean;
  driven: boolean;
  selected: boolean;
  task: string;
}

export type InspectInfo =
  | { kind: 'cop'; id: number; name: string; matricule: string; grade: string; specialty: string; unit: string; state: string; experience: number; fatigue: number; health: number; stress: number; discipline: number; equipment: string[]; history: string[]; arrests: number; faults: number; leader: boolean; commander: boolean }
  | { kind: 'civ'; id: number; name: string; age: number; observed: string; state: string; anger: number; fear: number; health: number; offence: number; identified: boolean; serious: boolean; treated: boolean; journalist: boolean; profileHint: string }
  | { kind: 'vehicle'; id: number; name: string; typeName: string; role: string; condition: number; fuel: number; speed: number; passengers: number; capacity: number; detainees: number; detaineeCapacity: number; consumption: number; maxSpeed: number; siren: boolean; driven: boolean };

export interface Toast {
  id: number;
  text: string;
  level: 'warn' | 'alert' | 'good' | 'info';
  at: number;
}

export interface HudSnapshot {
  missionTitle: string;
  clock: string;
  time: number;
  duration: number;
  speed: number;
  paused: boolean;
  metrics: Metrics;
  budget: number;
  phase: string;
  objectives: ObjectiveState[];
  units: UnitSummary[];
  vehicles: VehicleSummary[];
  log: LogEntry[];
  decisions: ActiveEvent[];
  inspect: InspectInfo | null;
  mode: 'none' | 'arrest' | 'gas' | 'face' | 'embark';
  cameraMode: 'tactical' | 'immersive' | 'vehicle';
  warnings: number;
  gasStock: number;
  gasAllowed: boolean;
  selectedOfficers: number;
  fps: number;
  tensionHistory: number[];
  ended: boolean;
  weather: string;
  crowd: number;
  detained: number;
  injured: number;
  riot: number;
}

interface HudState {
  snap: HudSnapshot | null;
  toasts: Toast[];
  box: { x0: number; y0: number; x1: number; y1: number } | null;
  dashboard: boolean;
  pauseMenu: boolean;
  set: (s: HudSnapshot) => void;
  toast: (text: string, level: Toast['level']) => void;
  setBox: (b: HudState['box']) => void;
  toggleDashboard: (v?: boolean) => void;
  setPauseMenu: (v: boolean) => void;
  reset: () => void;
}

let toastId = 1;

export const useHud = create<HudState>((set, get) => ({
  snap: null,
  toasts: [],
  box: null,
  dashboard: false,
  pauseMenu: false,
  set: (snap) => set({ snap }),
  toast: (text, level) => {
    const now = performance.now();
    const toasts = [...get().toasts.filter((t) => now - t.at < 6000), { id: toastId++, text, level, at: now }].slice(-5);
    set({ toasts });
  },
  setBox: (box) => set({ box }),
  toggleDashboard: (v) => set({ dashboard: v ?? !get().dashboard }),
  setPauseMenu: (pauseMenu) => set({ pauseMenu }),
  reset: () => set({ snap: null, toasts: [], box: null, dashboard: false, pauseMenu: false }),
}));
