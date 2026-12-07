export type Quality = 'low' | 'medium' | 'high' | 'ultra';

export interface Settings {
  quality: Quality;
  master: number;
  music: number;
  sfx: number;
  ambience: number;
  radioVoice: boolean;
  edgeScroll: boolean;
  showFps: boolean;
  invertRotate: boolean;
}

export interface QualityPreset {
  label: string;
  pixelRatio: number;
  antialias: boolean;
  shadows: boolean;
  shadowMap: number;
  maxCrowd: number;
  rain: number;
  dynamicLights: boolean;
  bloom: boolean;
  detail: number;
  lampLights: number;
}

export const QUALITY: Record<Quality, QualityPreset> = {
  low: { label: 'Faible', pixelRatio: 0.75, antialias: false, shadows: false, shadowMap: 0, maxCrowd: 140, rain: 1200, dynamicLights: false, bloom: false, detail: 0, lampLights: 0 },
  medium: { label: 'Moyen', pixelRatio: 1, antialias: false, shadows: true, shadowMap: 1024, maxCrowd: 200, rain: 2500, dynamicLights: false, bloom: false, detail: 1, lampLights: 0 },
  high: { label: 'Élevé', pixelRatio: 1.5, antialias: true, shadows: true, shadowMap: 2048, maxCrowd: 260, rain: 4000, dynamicLights: true, bloom: false, detail: 1, lampLights: 4 },
  ultra: { label: 'Ultra', pixelRatio: 2, antialias: true, shadows: true, shadowMap: 4096, maxCrowd: 320, rain: 7000, dynamicLights: true, bloom: true, detail: 1, lampLights: 8 },
};

export const DEFAULT_SETTINGS: Settings = {
  quality: 'medium',
  master: 0.8,
  music: 0.5,
  sfx: 0.8,
  ambience: 0.7,
  radioVoice: true,
  edgeScroll: false,
  showFps: false,
  invertRotate: false,
};

const KEY = 'crisis-command-settings-v1';

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {
    /* stockage indisponible */
  }
  return { ...DEFAULT_SETTINGS };
}

export function saveSettings(s: Settings) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* ignore */
  }
}
