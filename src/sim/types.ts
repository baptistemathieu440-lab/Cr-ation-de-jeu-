import type { Vec2 } from '../core/math';
import type { EquipmentId } from '../data/equipment';
import type { SpecialtyId } from '../data/ranks';
import type { TrainingId, UnitKind } from '../data/units';
import type { VehicleTypeId } from '../data/vehicles';

export type CivProfile = 'peaceful' | 'determined' | 'worried' | 'hostile' | 'agitator' | 'journalist' | 'passerby' | 'supporter';

export const PROFILE_LABELS: Record<CivProfile, string> = {
  peaceful: 'Manifestant pacifique',
  determined: 'Manifestant déterminé',
  worried: 'Personne inquiète',
  hostile: 'Personne hostile',
  agitator: 'Individu perturbateur',
  journalist: 'Journaliste',
  passerby: 'Passant',
  supporter: 'Supporter',
};

export type CivState =
  | 'idle' | 'wander' | 'march' | 'rally' | 'confront' | 'throw' | 'vandalize' | 'flee' | 'disperse'
  | 'film' | 'injured' | 'detained' | 'evacuate' | 'resist' | 'gone';

export const CIV_STATE_LABELS: Record<CivState, string> = {
  idle: 'Statique', wander: 'Déambule', march: 'Défile', rally: 'Rassemblé', confront: 'Provocation', throw: 'Jets de projectiles',
  vandalize: 'Dégradations', flee: 'Fuit', disperse: 'Quitte les lieux', film: 'Filme', injured: 'Blessé', detained: 'Interpellé',
  evacuate: 'Évacue', resist: 'Se soustrait', gone: 'Parti',
};

export interface CivTraits {
  aggression: number;
  fearfulness: number;
  conformity: number;
  commitment: number;
}

export interface Civilian {
  kind: 'civ';
  id: number;
  name: string;
  age: number;
  profile: CivProfile;
  traits: CivTraits;
  x: number;
  z: number;
  vx: number;
  vz: number;
  heading: number;
  speed: number; // vitesse de marche de base
  anger: number; // 0..1
  fear: number; // 0..1
  health: number; // 0..100
  serious: boolean;
  treated: boolean;
  state: CivState;
  stateTime: number;
  goal: Vec2 | null;
  path: Vec2[];
  pathIdx: number;
  pathPending: boolean;
  stuck: number;
  /** décalage dans le cortège (le long / latéral) */
  marchOffset: { along: number; lateral: number };
  rallyOffset: Vec2;
  /** preuves d’infractions accumulées (0..1) */
  offence: number;
  cooldown: number;
  targetShop: number;
  escortedBy: number;
  groupTag: 'main' | 'counter' | 'infiltrated' | 'ambient';
  /** apparence */
  look: { skin: number; top: number; bottom: number; hair: number; sign: boolean; child: boolean; hat: boolean; camera: boolean; vest: boolean };
  animPhase: number;
  anim: AnimKind;
  inZoneTime: number;
  lastHitBy: number;
  resistChecked: boolean;
}

export type AnimKind = 'idle' | 'walk' | 'run' | 'chant' | 'throw' | 'film' | 'lie' | 'cuffed' | 'shield' | 'talk' | 'aid' | 'sit';

export type CopState =
  | 'formation' | 'moving' | 'arresting' | 'escorting' | 'aiding' | 'mediating' | 'retreating' | 'resting'
  | 'incapacitated' | 'embarked' | 'detached';

export const COP_STATE_LABELS: Record<CopState, string> = {
  formation: 'En formation', moving: 'Déplacement', arresting: 'Interpellation', escorting: 'Conduite au fourgon', aiding: 'Premiers secours',
  mediating: 'Dialogue', retreating: 'Repli (blessé)', resting: 'Repos', incapacitated: 'Hors de combat', embarked: 'Embarqué', detached: 'Détaché',
};

export interface Officer {
  kind: 'cop';
  id: number;
  personnelId: string;
  unitId: string;
  name: string;
  matricule: string;
  grade: string;
  specialty: SpecialtyId;
  experience: number; // 0..100
  discipline: number; // 0..100
  fatigue: number; // 0..100
  health: number; // 0..100
  stress: number; // 0..100
  equipment: EquipmentId[];
  history: string[];
  isLeader: boolean;
  isCommander: boolean;
  x: number;
  z: number;
  vx: number;
  vz: number;
  heading: number;
  state: CopState;
  slot: Vec2;
  slotHeading: number;
  manualTarget: Vec2 | null;
  targetId: number;
  path: Vec2[];
  pathIdx: number;
  stateTime: number;
  vehicleId: number;
  animPhase: number;
  anim: AnimKind;
  hitsTaken: number;
  arrests: number;
  aidGiven: number;
  faults: number;
  lastReport: number;
}

export type Formation = 'line' | 'double' | 'column' | 'wedge' | 'circle' | 'spread';
export const FORMATION_LABELS: Record<Formation, string> = {
  line: 'Ligne', double: 'Double ligne', column: 'Colonne', wedge: 'Coin', circle: 'Cercle', spread: 'Dispersée',
};

export type Posture = 'dialogue' | 'vigilance' | 'fermete';
export const POSTURE_LABELS: Record<Posture, string> = { dialogue: 'Dialogue', vigilance: 'Vigilance', fermete: 'Fermeté' };

export type UnitOrder = 'hold' | 'move' | 'push' | 'mediate' | 'rest' | 'evacuate' | 'aid' | 'embarked';
export const ORDER_LABELS: Record<UnitOrder, string> = {
  hold: 'Tenir la position', move: 'Déplacement', push: 'Repousser', mediate: 'Dialogue', rest: 'Relève / repos', evacuate: 'Évacuation', aid: 'Secours', embarked: 'Embarquée',
};

export interface Unit {
  id: string;
  name: string;
  callsign: string;
  kind: UnitKind | 'command';
  color: string;
  memberIds: number[];
  leaderId: number;
  formation: Formation;
  posture: Posture;
  order: UnitOrder;
  anchor: Vec2; // centre de formation courant
  target: Vec2; // destination
  facing: number;
  /** cap transitoire pendant un déplacement */
  facingMove?: number;
  path: Vec2[];
  pathIdx: number;
  trainings: TrainingId[];
  orderTime: number;
  pressure: number; // pression de la foule ressentie 0..1
  radioDelayUntil: number;
  vehicleId: number;
}

export interface Vehicle {
  id: number;
  type: VehicleTypeId;
  name: string;
  fleetId: string;
  x: number;
  z: number;
  heading: number;
  speed: number;
  steer: number;
  condition: number; // 0..100
  fuel: number; // litres
  odometer: number;
  path: Vec2[];
  pathIdx: number;
  target: Vec2 | null;
  playerDriven: boolean;
  passengers: number[];
  detainees: number[];
  siren: boolean;
  lights: boolean;
  task: 'none' | 'evacuate' | 'return' | 'water';
  taskTarget: number;
  wheelRot: number;
  waterCooldown: number;
  patients: number;
}

export interface Projectile {
  id: number;
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  from: number;
  life: number;
}

export interface GasCloud {
  id: number;
  x: number;
  z: number;
  radius: number;
  life: number;
  maxLife: number;
}

export interface Fire {
  id: number;
  x: number;
  z: number;
  intensity: number; // 0..1
  shopId: number;
  extinguishing: number;
}

export interface WaterJet {
  vehicleId: number;
  life: number;
}

export interface Metrics {
  tension: number;
  civilSafety: number;
  agentState: number;
  publicTrust: number;
  procedure: number;
  cost: number;
  efficiency: number;
  media: number;
}

export type LogLevel = 'info' | 'radio' | 'warn' | 'alert' | 'good';
export interface LogEntry {
  t: number; // secondes de mission
  clock: string;
  level: LogLevel;
  text: string;
  pos?: Vec2;
}

export interface IncidentRecord {
  t: number;
  clock: string;
  kind: 'fault' | 'injury' | 'damage' | 'arrest' | 'force' | 'event' | 'good';
  severity: 1 | 2 | 3;
  text: string;
  officer?: string;
  witnessed: boolean;
}

export type Weather = 'clear' | 'cloudy' | 'rain' | 'fog';
export const WEATHER_LABELS: Record<Weather, string> = { clear: 'Dégagé', cloudy: 'Nuageux', rain: 'Pluie', fog: 'Brouillard' };

export type Command =
  | { t: 'move'; unitIds: string[]; x: number; z: number; facing?: number }
  | { t: 'moveOfficers'; ids: number[]; x: number; z: number }
  | { t: 'rejoin'; ids: number[] }
  | { t: 'formation'; unitIds: string[]; formation: Formation }
  | { t: 'posture'; unitIds: string[]; posture: Posture }
  | { t: 'hold'; unitIds: string[] }
  | { t: 'face'; unitIds: string[]; x: number; z: number }
  | { t: 'push'; unitIds: string[] }
  | { t: 'mediate'; unitIds: string[] }
  | { t: 'warning' }
  | { t: 'arrest'; unitIds: string[]; officerIds: number[]; targetId: number }
  | { t: 'gas'; unitIds: string[]; x: number; z: number }
  | { t: 'aid'; unitIds: string[] }
  | { t: 'rest'; unitIds: string[] }
  | { t: 'evacuate'; unitIds: string[] }
  | { t: 'embark'; unitIds: string[]; vehicleId: number }
  | { t: 'disembark'; vehicleId: number }
  | { t: 'vehicleMove'; vehicleId: number; x: number; z: number }
  | { t: 'vehicleSiren'; vehicleId: number; on: boolean }
  | { t: 'vehicleWater'; vehicleId: number }
  | { t: 'vehicleDrive'; vehicleId: number; on: boolean }
  | { t: 'eventChoice'; eventId: number; choice: number };
