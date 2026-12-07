/**
 * Le Château-Cuisine du Roi Brocoli : carte fixe, identique sur le serveur et chez tous les joueurs.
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

export const MAP_W = 2040;
export const MAP_H = 1260;
export const CELL = 10;
export const PLAYER_R = 14;

export const ROOMS: Room[] = [
  { id: 'cuisine', name: 'Grande Cuisine', x: 800, y: 450, w: 420, h: 340, floor: 0xf3e3c3, floor2: 0xe9d3a8 },
  { id: 'garde', name: 'Garde-manger', x: 200, y: 120, w: 360, h: 280, floor: 0xd8c3a0, floor2: 0xcbb48e },
  { id: 'fours', name: 'Salle des Fours', x: 1450, y: 120, w: 380, h: 300, floor: 0xe7b9a0, floor2: 0xdba68a },
  { id: 'cave', name: 'Cave à Fromages', x: 200, y: 860, w: 380, h: 300, floor: 0xb9b2c9, floor2: 0xa9a1bb },
  { id: 'plonge', name: 'La Plonge', x: 1450, y: 860, w: 380, h: 300, floor: 0xbfe0e8, floor2: 0xaed3dd },
  { id: 'trone', name: 'Salle du Trône', x: 850, y: 60, w: 320, h: 250, floor: 0xf2c6d6, floor2: 0xe8b2c6 },
  { id: 'compteur', name: 'Compteur', x: 880, y: 1000, w: 260, h: 200, floor: 0xcfd6c4, floor2: 0xbec7b1 },
];

export const CORRIDORS: Rect[] = [
  { x: 340, y: 400, w: 90, h: 460 }, // ouest vertical (garde-manger ↔ cave)
  { x: 340, y: 560, w: 460, h: 90 }, // ouest horizontal → cuisine
  { x: 1590, y: 420, w: 90, h: 440 }, // est vertical (fours ↔ plonge)
  { x: 1220, y: 560, w: 460, h: 90 }, // est horizontal → cuisine
  { x: 965, y: 310, w: 90, h: 140 }, // trône ↔ cuisine
  { x: 965, y: 790, w: 90, h: 210 }, // cuisine ↔ compteur
];

/** meubles : bloquent le passage */
export const FURNITURE: (Rect & { kind: string })[] = [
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
];

export const STATIONS: Station[] = [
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
];

/** conduits / placards : les Frites passent de l'un à l'autre (même groupe) */
export const VENTS: Vent[] = [
  { id: 0, group: 0, x: 240, y: 365 },
  { id: 1, group: 0, x: 240, y: 900 },
  { id: 2, group: 0, x: 845, y: 490 },
  { id: 3, group: 1, x: 1790, y: 385 },
  { id: 4, group: 1, x: 1790, y: 900 },
  { id: 5, group: 1, x: 1130, y: 100 },
];

export const FIX_POINTS: FixPoint[] = [
  { id: 'lum', kind: 'lumiere', x: 930, y: 1130, name: 'Compteur électrique' },
  { id: 'feu1', kind: 'feu', x: 1760, y: 380, name: 'Extincteur des fours' },
  { id: 'feu2', kind: 'feu', x: 1500, y: 905, name: 'Robinet de la plonge' },
];

export const BELL = { x: 1010, y: 620 };
export const SPAWN = { x: 1010, y: 620, r: 120 };

export const SPEED = 210;
export const RANGE = { use: 70, kill: 85, report: 110, bell: 120, vent: 55, fix: 70, power: 130 };
export const VISION = { crew: 320, impostor: 420, dark: 125 };

/** grille de collision (true = praticable) */
export class Grid {
  readonly cols = Math.ceil(MAP_W / CELL);
  readonly rows = Math.ceil(MAP_H / CELL);
  readonly cells = new Uint8Array(this.cols * this.rows);
  constructor() {
    const mark = (r: Rect, v: number) => {
      for (let cy = Math.floor(r.y / CELL); cy < Math.ceil((r.y + r.h) / CELL); cy++)
        for (let cx = Math.floor(r.x / CELL); cx < Math.ceil((r.x + r.w) / CELL); cx++)
          if (cx >= 0 && cy >= 0 && cx < this.cols && cy < this.rows) this.cells[cy * this.cols + cx] = v;
    };
    for (const r of ROOMS) mark(r, 1);
    for (const r of CORRIDORS) mark(r, 1);
    for (const f of FURNITURE) mark(f, 0);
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

export function roomAt(x: number, y: number): Room | null {
  return ROOMS.find((r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) ?? null;
}
export function placeName(x: number, y: number) {
  return roomAt(x, y)?.name ?? 'un couloir';
}

export function spawnPoint(i: number, n: number) {
  const a = (i / Math.max(1, n)) * Math.PI * 2 - Math.PI / 2;
  return { x: Math.round(SPAWN.x + Math.cos(a) * SPAWN.r * 1.25), y: Math.round(SPAWN.y + Math.sin(a) * SPAWN.r) };
}
