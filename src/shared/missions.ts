import type { Vec } from './geom';
import type { CivKind } from './protocol';

export type PhaseKind = 'rassemblement' | 'cortege' | 'place' | 'stade' | 'dispersion';
export interface Phase {
  at: number;
  kind: PhaseKind;
  label: string;
}

export interface CrowdGroup {
  count: number;
  kinds: Partial<Record<CivKind, number>>;
  spawn: Vec;
  spread: number;
  /** temps d'arrivée (s) */
  at: number;
  /** point de rassemblement final (phase "place") */
  rally: Vec;
  rallyRadius: number;
  /** 0 / 1 pour les supporters, -1 sinon */
  team: number;
  /** porte du stade (phase "stade") */
  gate?: Vec;
}

export type ObjectiveKind = 'cortege' | 'tensionMoyenne' | 'intrusions' | 'boutiques' | 'interpellations' | 'blesses' | 'agentsTouches' | 'bagarres' | 'aucuneErreur';
export interface ObjectiveDef {
  kind: ObjectiveKind;
  label: string;
  primary: boolean;
  value: number;
}

export type EventKind = 'pigeons' | 'pizza' | 'banane' | 'chien' | 'averse' | 'casseurs' | 'rumeur' | 'fanfare' | 'megaphone' | 'renforts' | 'mamie' | 'selfie';

export interface MissionDef {
  id: string;
  title: string;
  emoji: string;
  pitch: string;
  briefing: string;
  difficulty: 1 | 2 | 3;
  duration: number;
  squads: number;
  vans: number;
  cannons: number;
  route?: Vec[];
  groups: CrowdGroup[];
  phases: Phase[];
  objectives: ObjectiveDef[];
  events: EventKind[];
  eventEvery: [number, number];
  /** colère de base de la foule */
  baseAnger: number;
}

const PLACE: Vec = { x: 800, y: 430 };

export const MISSIONS: MissionDef[] = [
  {
    id: 'retraites',
    title: 'La marche des retraités',
    emoji: '👵',
    pitch: 'Un cortège tranquille… en théorie.',
    briefing: 'Des retraités défilent sur le boulevard jusqu’à la Place de la Mairie. Escortez le cortège, ne bloquez pas sa route et gardez tout le monde de bonne humeur.',
    difficulty: 1,
    duration: 300,
    squads: 3,
    vans: 1,
    cannons: 0,
    route: [{ x: 20, y: 560 }, { x: 600, y: 560 }, { x: 800, y: 480 }, { x: 800, y: 400 }],
    groups: [{ count: 80, kinds: { pacifique: 80, agite: 16, casseur: 4 }, spawn: { x: 60, y: 560 }, spread: 40, at: 0, rally: PLACE, rallyRadius: 120, team: -1 }],
    phases: [
      { at: 0, kind: 'rassemblement', label: 'Rassemblement' },
      { at: 25, kind: 'cortege', label: 'Défilé sur le boulevard' },
      { at: 210, kind: 'place', label: 'Discours sur la place' },
      { at: 270, kind: 'dispersion', label: 'Dispersion' },
    ],
    objectives: [
      { kind: 'cortege', label: 'Le cortège arrive sur la place', primary: true, value: 0.95 },
      { kind: 'tensionMoyenne', label: 'Tension moyenne sous 40', primary: true, value: 40 },
      { kind: 'aucuneErreur', label: 'Aucune interpellation injustifiée', primary: false, value: 0 },
      { kind: 'agentsTouches', label: 'Moins de 3 agents touchés', primary: false, value: 2 },
    ],
    events: ['pigeons', 'pizza', 'fanfare', 'chien', 'mamie', 'averse', 'banane', 'selfie'],
    eventEvery: [35, 55],
    baseAnger: 0.12,
  },
  {
    id: 'reforme',
    title: 'Manif sous tension',
    emoji: '📢',
    pitch: 'Des casseurs se cachent dans le cortège.',
    briefing: 'Une manifestation contre une réforme remonte le boulevard depuis l’est. Des casseurs infiltrés visent les vitrines. Protégez les commerces et interpellez les fauteurs de troubles… pas les innocents !',
    difficulty: 2,
    duration: 360,
    squads: 4,
    vans: 2,
    cannons: 0,
    route: [{ x: 1580, y: 560 }, { x: 1000, y: 560 }, { x: 800, y: 480 }, { x: 800, y: 400 }],
    groups: [
      { count: 110, kinds: { pacifique: 62, agite: 28, casseur: 10 }, spawn: { x: 1540, y: 560 }, spread: 40, at: 0, rally: PLACE, rallyRadius: 140, team: -1 },
    ],
    phases: [
      { at: 0, kind: 'rassemblement', label: 'Rassemblement' },
      { at: 20, kind: 'cortege', label: 'Défilé sur le boulevard' },
      { at: 240, kind: 'place', label: 'Rassemblement place de la Mairie' },
      { at: 320, kind: 'dispersion', label: 'Dispersion' },
    ],
    objectives: [
      { kind: 'boutiques', label: 'Dégâts des boutiques sous 30 %', primary: true, value: 30 },
      { kind: 'tensionMoyenne', label: 'Tension moyenne sous 60', primary: true, value: 60 },
      { kind: 'interpellations', label: 'Interpeller au moins 3 casseurs', primary: false, value: 3 },
      { kind: 'aucuneErreur', label: 'Aucune interpellation injustifiée', primary: false, value: 0 },
    ],
    events: ['casseurs', 'rumeur', 'pizza', 'banane', 'megaphone', 'renforts', 'pigeons', 'averse'],
    eventEvery: [30, 50],
    baseAnger: 0.28,
  },
  {
    id: 'mairie',
    title: 'Protégez la Mairie !',
    emoji: '🏛️',
    pitch: 'Personne ne doit atteindre le parvis.',
    briefing: 'Une foule en colère converge vers la Mairie. Formez des lignes devant le parvis (zone rouge) et empêchez les intrusions. Le canon à eau est disponible… avec modération.',
    difficulty: 2,
    duration: 360,
    squads: 4,
    vans: 1,
    cannons: 1,
    groups: [
      { count: 70, kinds: { pacifique: 55, agite: 35, casseur: 10 }, spawn: { x: 360, y: 1060 }, spread: 30, at: 0, rally: { x: 760, y: 450 }, rallyRadius: 120, team: -1 },
      { count: 70, kinds: { pacifique: 55, agite: 35, casseur: 10 }, spawn: { x: 1240, y: 1060 }, spread: 30, at: 40, rally: { x: 860, y: 450 }, rallyRadius: 120, team: -1 },
    ],
    phases: [
      { at: 0, kind: 'place', label: 'La foule converge vers la Mairie' },
      { at: 320, kind: 'dispersion', label: 'Dispersion' },
    ],
    objectives: [
      { kind: 'intrusions', label: 'Maximum 8 intrusions sur le parvis', primary: true, value: 8 },
      { kind: 'agentsTouches', label: 'Maximum 6 agents touchés', primary: false, value: 6 },
      { kind: 'interpellations', label: 'Interpeller au moins 2 casseurs', primary: false, value: 2 },
    ],
    events: ['casseurs', 'rumeur', 'averse', 'mamie', 'megaphone', 'renforts', 'selfie', 'chien'],
    eventEvery: [30, 50],
    baseAnger: 0.35,
  },
  {
    id: 'derby',
    title: 'Derby à haut risque',
    emoji: '⚽',
    pitch: 'Les Rouges contre les Violets. Séparez-les !',
    briefing: 'Les supporters du Valmont FC (rouges) et du Port-Royal (violets) se rendent au stade. Empêchez les deux groupes de se croiser : placez vos unités entre eux et escortez-les jusqu’à leurs portes.',
    difficulty: 3,
    duration: 360,
    squads: 4,
    vans: 2,
    cannons: 0,
    groups: [
      { count: 60, kinds: { supporterA: 100 }, spawn: { x: 40, y: 560 }, spread: 40, at: 0, rally: { x: 1060, y: 440 }, rallyRadius: 90, team: 0, gate: { x: 1290, y: 700 } },
      { count: 60, kinds: { supporterB: 100 }, spawn: { x: 1585, y: 560 }, spread: 30, at: 0, rally: { x: 1450, y: 560 }, rallyRadius: 60, team: 1, gate: { x: 1435, y: 885 } },
    ],
    phases: [
      { at: 0, kind: 'place', label: 'Les supporters se regroupent' },
      { at: 200, kind: 'stade', label: 'Entrée au stade' },
    ],
    objectives: [
      { kind: 'bagarres', label: 'Moins de 25 s de bagarres', primary: true, value: 25 },
      { kind: 'blesses', label: 'Moins de 6 blessés', primary: true, value: 6 },
      { kind: 'interpellations', label: 'Interpeller au moins 2 hooligans', primary: false, value: 2 },
    ],
    events: ['pizza', 'rumeur', 'fanfare', 'pigeons', 'renforts', 'chien', 'selfie'],
    eventEvery: [30, 45],
    baseAnger: 0.3,
  },
  {
    id: 'fete',
    title: 'Fête de la musique XXL',
    emoji: '🎸',
    pitch: 'Une foule énorme, des surprises partout.',
    briefing: 'Toute la ville fait la fête sur la place et le boulevard. Gardez l’ambiance festive : calmez les excités, protégez les boutiques et gérez les imprévus.',
    difficulty: 3,
    duration: 420,
    squads: 5,
    vans: 2,
    cannons: 1,
    groups: [
      { count: 90, kinds: { pacifique: 75, agite: 20, casseur: 5 }, spawn: { x: 60, y: 560 }, spread: 40, at: 0, rally: PLACE, rallyRadius: 200, team: -1 },
      { count: 70, kinds: { pacifique: 75, agite: 20, casseur: 5 }, spawn: { x: 1540, y: 560 }, spread: 40, at: 50, rally: { x: 1000, y: 560 }, rallyRadius: 160, team: -1 },
      { count: 50, kinds: { pacifique: 70, agite: 22, casseur: 8 }, spawn: { x: 20, y: 925 }, spread: 25, at: 120, rally: { x: 600, y: 560 }, rallyRadius: 160, team: -1 },
    ],
    phases: [
      { at: 0, kind: 'place', label: 'La fête bat son plein' },
      { at: 380, kind: 'dispersion', label: 'Fin des concerts' },
    ],
    objectives: [
      { kind: 'tensionMoyenne', label: 'Tension moyenne sous 50', primary: true, value: 50 },
      { kind: 'boutiques', label: 'Dégâts des boutiques sous 25 %', primary: true, value: 25 },
      { kind: 'blesses', label: 'Moins de 4 blessés', primary: false, value: 4 },
      { kind: 'aucuneErreur', label: 'Aucune interpellation injustifiée', primary: false, value: 0 },
    ],
    events: ['fanfare', 'pizza', 'banane', 'chien', 'casseurs', 'averse', 'rumeur', 'mamie', 'megaphone', 'selfie', 'pigeons'],
    eventEvery: [25, 40],
    baseAnger: 0.22,
  },
];

export const missionById = (id: string) => MISSIONS.find((m) => m.id === id) ?? MISSIONS[0];
