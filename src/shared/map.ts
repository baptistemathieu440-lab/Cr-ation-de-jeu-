/**
 * Cartes du jeu : données fixes, identiques sur le serveur et chez tous les joueurs.
 * Unités = pixels du monde. Tout ce qui n'est pas une pièce ou un couloir est un mur.
 */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface Room extends Rect {
  id: string;
  name: string;
  floor: number;
  floor2: number;
}
export type TaskType = 'eplucher' | 'crepe' | 'tri' | 'remuer' | 'coffre' | 'feux';
export interface Station {
  id: number;
  name: string;
  type: TaskType;
  x: number;
  y: number;
  room: string;
}
export interface Vent {
  id: number;
  group: number;
  x: number;
  y: number;
}
export interface FixPoint {
  id: string;
  kind: 'lumiere' | 'feu';
  x: number;
  y: number;
  name: string;
}

export const CELL = 10;
export const PLAYER_R = 14;

export type Furniture = Rect & { kind: string };
export interface MapDef {
  id: string;
  name: string;
  emoji: string;
  desc: string;
  w: number;
  h: number;
  /** couleurs du décor */
  wall: number;
  wall2: number;
  corridor: number;
  rooms: Room[],
  corridors: Rect[];
  furniture: Furniture[];
  stations: Station[];
  vents: Vent[];
  fixPoints: FixPoint[];
  bell: { x: number; y: number };
  spawn: { x: number; y: number; r: number };
}

/** Carte 1 : le Château-Cuisine du Roi Brocoli */
const CHATEAU: MapDef = {
  id: 'chateau',
  name: 'Le Château-Cuisine',
  emoji: '🏰',
  desc: 'Le château du Roi Brocoli : une grande cuisine au centre, six pièces autour.',
  w: 2040,
  h: 1260,
  wall: 0x3b2458,
  wall2: 0x5a3a82,
  corridor: 0xc9b8a3,
  rooms: [
  { id: 'cuisine', name: 'Grande Cuisine', x: 800, y: 450, w: 420, h: 340, floor: 0xf3e3c3, floor2: 0xe9d3a8 },
  { id: 'garde', name: 'Garde-manger', x: 200, y: 120, w: 360, h: 280, floor: 0xd8c3a0, floor2: 0xcbb48e },
  { id: 'fours', name: 'Salle des Fours', x: 1450, y: 120, w: 380, h: 300, floor: 0xe7b9a0, floor2: 0xdba68a },
  { id: 'cave', name: 'Cave à Fromages', x: 200, y: 860, w: 380, h: 300, floor: 0xb9b2c9, floor2: 0xa9a1bb },
  { id: 'plonge', name: 'La Plonge', x: 1450, y: 860, w: 380, h: 300, floor: 0xbfe0e8, floor2: 0xaed3dd },
  { id: 'trone', name: 'Salle du Trône', x: 850, y: 60, w: 320, h: 250, floor: 0xf2c6d6, floor2: 0xe8b2c6 },
  { id: 'compteur', name: 'Compteur', x: 880, y: 1000, w: 260, h: 200, floor: 0xcfd6c4, floor2: 0xbec7b1 },
],
  corridors: [
  { x: 340, y: 400, w: 90, h: 460 }, // ouest vertical (garde-manger ↔ cave)
  { x: 340, y: 560, w: 460, h: 90 }, // ouest horizontal → cuisine
  { x: 1590, y: 420, w: 90, h: 440 }, // est vertical (fours ↔ plonge)
  { x: 1220, y: 560, w: 460, h: 90 }, // est horizontal → cuisine
  { x: 965, y: 310, w: 90, h: 140 }, // trône ↔ cuisine
  { x: 965, y: 790, w: 90, h: 210 }, // cuisine ↔ compteur
],
  furniture: [
  { x: 930, y: 570, w: 160, h: 100, kind: 'table' }, // table centrale + cloche
  { x: 215, y: 132, w: 330, h: 30, kind: 'etagere' },
  { x: 470, y: 300, w: 60, h: 60, kind: 'caisse' },
  { x: 1465, y: 132, w: 350, h: 40, kind: 'four' },
  { x: 230, y: 1085, w: 130, h: 60, kind: 'fromage' },
  { x: 480, y: 890, w: 60, h: 60, kind: 'tonneau' },
  { x: 1465, y: 1110, w: 350, h: 36, kind: 'evier' },
  { x: 900, y: 140, w: 220, h: 60, kind: 'banquet' },
  { x: 900, y: 1165, w: 220, h: 26, kind: 'panneau' },
  { x: 815, y: 760, w: 90, h: 22, kind: 'plan' },
],
  stations: [
  { id: 0, name: 'Éplucher les patates', type: 'eplucher', x: 300, y: 195, room: 'garde' },
  { id: 1, name: 'Ranger les conserves', type: 'tri', x: 500, y: 262, room: 'garde' },
  { id: 2, name: 'Faire sauter les crêpes', type: 'crepe', x: 1550, y: 205, room: 'fours' },
  { id: 3, name: 'Allumer les fours', type: 'feux', x: 1750, y: 205, room: 'fours' },
  { id: 4, name: 'Retourner les meules', type: 'remuer', x: 300, y: 1045, room: 'cave' },
  { id: 5, name: 'Ouvrir le coffre à truffes', type: 'coffre', x: 510, y: 990, room: 'cave' },
  { id: 6, name: 'Faire la vaisselle', type: 'remuer', x: 1600, y: 1070, room: 'plonge' },
  { id: 7, name: 'Trier les couverts', type: 'tri', x: 1760, y: 930, room: 'plonge' },
  { id: 8, name: 'Dresser la table du Roi', type: 'tri', x: 1010, y: 235, room: 'trone' },
  { id: 9, name: 'Remuer la soupe', type: 'remuer', x: 860, y: 730, room: 'cuisine' },
  { id: 10, name: 'Régler les disjoncteurs', type: 'coffre', x: 1060, y: 1125, room: 'compteur' },
  { id: 11, name: 'Goûter la sauce', type: 'crepe', x: 1170, y: 500, room: 'cuisine' },
],
  vents: [
  { id: 0, group: 0, x: 240, y: 365 },
  { id: 1, group: 0, x: 240, y: 900 },
  { id: 2, group: 0, x: 845, y: 490 },
  { id: 3, group: 1, x: 1790, y: 385 },
  { id: 4, group: 1, x: 1790, y: 900 },
  { id: 5, group: 1, x: 1130, y: 100 },
],
  fixPoints: [
  { id: 'lum', kind: 'lumiere', x: 930, y: 1130, name: 'Compteur électrique' },
  { id: 'feu1', kind: 'feu', x: 1760, y: 380, name: 'Extincteur des fours' },
  { id: 'feu2', kind: 'feu', x: 1500, y: 905, name: 'Robinet de la plonge' },
],
  bell: { x: 1010, y: 620 },
  spawn: { x: 1010, y: 620, r: 120 },
};

/** Carte 2 : le Bateau-Raclette « Le Fondant » */
const BATEAU: MapDef = {
  id: 'bateau',
  name: 'Le Bateau-Raclette',
  emoji: '🚢',
  desc: 'Un paquebot qui sent bon le fromage fondu : de la salle des machines à la proue, gare aux longs couloirs !',
  w: 2100,
  h: 1100,
  wall: 0x1d3557,
  wall2: 0x457b9d,
  corridor: 0xc8a27a,
  rooms: [
    { id: 'pont', name: 'Pont Principal', x: 900, y: 380, w: 420, h: 320, floor: 0xdeb887, floor2: 0xd2a679 },
    { id: 'machines', name: 'Salle des Machines', x: 150, y: 380, w: 360, h: 320, floor: 0xb0b7c3, floor2: 0x9fa7b5 },
    { id: 'proue', name: 'Cuisine de la Proue', x: 1650, y: 360, w: 380, h: 360, floor: 0xf6d6ad, floor2: 0xeec592 },
    { id: 'cabine', name: 'Cabine du Capitaine', x: 950, y: 60, w: 320, h: 220, floor: 0xc9ada7, floor2: 0xb89b94 },
    { id: 'cale', name: 'Cale à Fromages', x: 900, y: 820, w: 420, h: 240, floor: 0xe9d8a6, floor2: 0xdcc78e },
    { id: 'laverie', name: 'Laverie', x: 300, y: 820, w: 320, h: 220, floor: 0xcdeffb, floor2: 0xb5e3f5 },
    { id: 'frigo', name: 'Chambre Froide', x: 1650, y: 60, w: 300, h: 220, floor: 0xe0fbfc, floor2: 0xc2eef2 },
  ],
  corridors: [
    { x: 510, y: 500, w: 390, h: 80 }, // machines ↔ pont
    { x: 1320, y: 500, w: 330, h: 80 }, // pont ↔ proue
    { x: 1065, y: 280, w: 90, h: 100 }, // pont ↔ cabine
    { x: 1065, y: 700, w: 90, h: 120 }, // pont ↔ cale
    { x: 380, y: 700, w: 80, h: 120 }, // machines ↔ laverie
    { x: 620, y: 900, w: 280, h: 80 }, // laverie ↔ cale
    { x: 1760, y: 280, w: 80, h: 80 }, // proue ↔ chambre froide
  ],
  furniture: [
    { x: 1030, y: 490, w: 160, h: 100, kind: 'table' },
    { x: 170, y: 400, w: 120, h: 120, kind: 'moteur' },
    { x: 180, y: 665, w: 200, h: 25, kind: 'panneau' },
    { x: 1860, y: 372, w: 155, h: 40, kind: 'four' },
    { x: 1665, y: 72, w: 270, h: 30, kind: 'etagere' },
    { x: 930, y: 990, w: 130, h: 60, kind: 'fromage' },
    { x: 1240, y: 840, w: 60, h: 60, kind: 'tonneau' },
    { x: 315, y: 1000, w: 290, h: 30, kind: 'evier' },
    { x: 1080, y: 75, w: 60, h: 60, kind: 'barre' },
    { x: 1880, y: 620, w: 120, h: 60, kind: 'caisse' },
  ],
  stations: [
    { id: 0, name: 'Graisser les hélices', type: 'remuer', x: 230, y: 565, room: 'machines' },
    { id: 1, name: 'Allumer la chaudière', type: 'feux', x: 420, y: 430, room: 'machines' },
    { id: 2, name: 'Retourner les raclettes', type: 'crepe', x: 1720, y: 455, room: 'proue' },
    { id: 3, name: 'Râper le fromage', type: 'eplucher', x: 1900, y: 455, room: 'proue' },
    { id: 4, name: 'Ranger les cornichons', type: 'tri', x: 1720, y: 135, room: 'frigo' },
    { id: 5, name: 'Code du congélateur', type: 'coffre', x: 1880, y: 215, room: 'frigo' },
    { id: 6, name: 'Laver les caquelons', type: 'remuer', x: 400, y: 960, room: 'laverie' },
    { id: 7, name: 'Plier les serviettes', type: 'tri', x: 560, y: 865, room: 'laverie' },
    { id: 8, name: 'Tenir la barre', type: 'crepe', x: 1185, y: 115, room: 'cabine' },
    { id: 9, name: 'Remplir le carnet de bord', type: 'coffre', x: 1000, y: 225, room: 'cabine' },
    { id: 10, name: 'Compter les meules', type: 'tri', x: 1000, y: 950, room: 'cale' },
    { id: 11, name: 'Écoper la cale', type: 'remuer', x: 1250, y: 1005, room: 'cale' },
  ],
  vents: [
    { id: 0, group: 0, x: 470, y: 655 },
    { id: 1, group: 0, x: 1275, y: 940 },
    { id: 2, group: 0, x: 945, y: 420 },
    { id: 3, group: 1, x: 1700, y: 680 },
    { id: 4, group: 1, x: 1700, y: 245 },
    { id: 5, group: 1, x: 1225, y: 100 },
  ],
  fixPoints: [
    { id: 'lum', kind: 'lumiere', x: 300, y: 640, name: 'Disjoncteur des machines' },
    { id: 'feu1', kind: 'feu', x: 1985, y: 440, name: 'Extincteur de la proue' },
    { id: 'feu2', kind: 'feu', x: 960, y: 865, name: 'Pompe de la cale' },
  ],
  bell: { x: 1110, y: 540 },
  spawn: { x: 1110, y: 540, r: 120 },
};

export const MAPS: MapDef[] = [CHATEAU, BATEAU];
export const getMap = (id: string | undefined) => MAPS.find((m) => m.id === id) ?? MAPS[0];

export const SPEED = 210;
export const RANGE = { use: 70, kill: 85, report: 110, bell: 120, vent: 55, fix: 70, power: 130 };
export const VISION = { crew: 320, impostor: 420, dark: 125 };

/** grille de collision (true = praticable) */
export class Grid {
  readonly cols: number;
  readonly rows: number;
  readonly cells: Uint8Array;
  constructor(readonly map: MapDef) {
    this.cols = Math.ceil(map.w / CELL);
    this.rows = Math.ceil(map.h / CELL);
    this.cells = new Uint8Array(this.cols * this.rows);
    const mark = (r: Rect, v: number) => {
      for (let cy = Math.floor(r.y / CELL); cy < Math.ceil((r.y + r.h) / CELL); cy++)
        for (let cx = Math.floor(r.x / CELL); cx < Math.ceil((r.x + r.w) / CELL); cx++)
          if (cx >= 0 && cy >= 0 && cx < this.cols && cy < this.rows) this.cells[cy * this.cols + cx] = v;
    };
    for (const r of map.rooms) mark(r, 1);
    for (const r of map.corridors) mark(r, 1);
    for (const f of map.furniture) mark(f, 0);
  }
  free(x: number, y: number) {
    const cx = Math.floor(x / CELL), cy = Math.floor(y / CELL);
    if (cx < 0 || cy < 0 || cx >= this.cols || cy >= this.rows) return false;
    return this.cells[cy * this.cols + cx] === 1;
  }
  /** un cercle de rayon PLAYER_R tient-il ici ? */
  fits(x: number, y: number) {
    if (!this.free(x, y)) return false;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      if (!this.free(x + Math.cos(a) * PLAYER_R, y + Math.sin(a) * PLAYER_R)) return false;
    }
    return true;
  }
  /** déplacement avec glissement le long des murs */
  move(x: number, y: number, dx: number, dy: number): { x: number; y: number } {
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 6));
    const sx = dx / steps, sy = dy / steps;
    for (let i = 0; i < steps; i++) {
      if (this.fits(x + sx, y)) x += sx;
      if (this.fits(x, y + sy)) y += sy;
    }
    return { x, y };
  }
}

export function roomAt(map: MapDef, x: number, y: number): Room | null {
  return map.rooms.find((r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) ?? null;
}
export function placeName(map: MapDef, x: number, y: number) {
  return roomAt(map, x, y)?.name ?? 'un couloir';
}

export function spawnPoint(map: MapDef, i: number, n: number) {
  const a = (i / Math.max(1, n)) * Math.PI * 2 - Math.PI / 2;
  const sp = map.spawn;
  return { x: Math.round(sp.x + Math.cos(a) * sp.r * 1.25), y: Math.round(sp.y + Math.sin(a) * sp.r) };
}
