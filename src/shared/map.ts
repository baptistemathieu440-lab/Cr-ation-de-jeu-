import { Rng } from './rng';
import type { Rect, Vec } from './geom';

/**
 * Ville de Valmont, vue du dessus (unités = pixels monde).
 * Carte fixe et identique sur le serveur et chez tous les clients : rien à transmettre.
 */
export const MAP_W = 1600;
export const MAP_H = 1100;

export type BuildingKind = 'immeuble' | 'boutique' | 'mairie' | 'stade';
export interface Building extends Rect {
  id: number;
  kind: BuildingKind;
  color: number;
  roof: number;
  name?: string;
  /** commerces : index dans la liste des boutiques */
  shop?: number;
}
export interface Road extends Rect {
  horizontal: boolean;
  main: boolean;
}
export interface Zone extends Rect {
  id: string;
  name: string;
}
export interface CityMap {
  roads: Road[];
  buildings: Building[];
  /** façades de commerce : point devant la vitrine */
  shops: { id: number; building: number; x: number; y: number; name: string }[];
  zones: Zone[];
  obstacles: Rect[];
  trees: Vec[];
  exits: Vec[];
}

const PALETTE = [0xf4a261, 0xe9c46a, 0x8ecae6, 0xb5838d, 0xa8dadc, 0xf6bd60, 0xcdb4db, 0x90be6d, 0xffafcc, 0xbde0fe];
const SHOP_NAMES = [
  'Boulangerie Dupain', 'Kebab du Coin', 'Pharmacie', 'Café des Sports', 'Tabac-Presse', 'Fleuriste', 'Opticien', 'Pizzeria Mamma',
  'Librairie', 'Supérette', 'Coiffeur Hair-Mès', 'Banque Valmontaise', 'Magasin de jouets', 'Glacier', 'Friperie', 'Crêperie',
];

export function buildMap(): CityMap {
  const rng = new Rng(4242);
  const roads: Road[] = [
    { x: 0, y: 150, w: MAP_W, h: 50, horizontal: true, main: false }, // rue du Nord
    { x: 0, y: 520, w: MAP_W, h: 80, horizontal: true, main: true }, // boulevard de la République
    { x: 0, y: 900, w: MAP_W, h: 50, horizontal: true, main: false }, // rue du Sud
    { x: 330, y: 0, w: 60, h: MAP_H, horizontal: false, main: false }, // avenue Ouest
    { x: 1210, y: 0, w: 60, h: MAP_H, horizontal: false, main: false }, // avenue Est
    { x: 780, y: 600, w: 40, h: 300, horizontal: false, main: false }, // rue du Marché
  ];
  const buildings: Building[] = [];
  const shops: CityMap['shops'] = [];
  const add = (r: Rect, kind: BuildingKind = 'immeuble', name?: string) => {
    const color = kind === 'mairie' ? 0xf1e4c3 : kind === 'stade' ? 0x9aa5b1 : rng.pick(PALETTE);
    const b: Building = { id: buildings.length, ...r, kind, color, roof: shade(color, 0.78), name };
    if (kind === 'boutique') {
      b.shop = shops.length;
      shops.push({ id: shops.length, building: b.id, x: r.x + r.w / 2, y: r.y - 10, name: SHOP_NAMES[shops.length % SHOP_NAMES.length] });
    }
    buildings.push(b);
  };
  /** remplit une bande avec des immeubles contigus de largeur variable */
  const row = (x0: number, x1: number, y: number, h: number, kind: BuildingKind = 'immeuble') => {
    let x = x0;
    while (x < x1 - 30) {
      const w = Math.min(x1 - x, rng.int(60, 120));
      add({ x, y, w: w - 4, h }, kind);
      x += w;
    }
  };
  const M = 12; // trottoir
  // nord
  row(M, 330 - M, M, 150 - 2 * M);
  row(390 + M, 1210 - M, M, 150 - 2 * M);
  row(1270 + M, MAP_W - M, M, 150 - 2 * M);
  // bande centrale nord
  row(M, 330 - M, 200 + M, 140);
  row(M, 330 - M, 360, 520 - M - 360);
  row(1270 + M, MAP_W - M, 200 + M, 140);
  row(1270 + M, MAP_W - M, 360, 520 - M - 360);
  // Place de la Mairie (bloc 390-1210 × 200-520) : la mairie au fond, le reste est une esplanade
  add({ x: 690, y: 212, w: 220, h: 88 }, 'mairie', 'Mairie de Valmont');
  // commerces sur le boulevard (sud) + immeubles derrière
  row(390 + M, 780 - M, 600 + M, 80, 'boutique');
  row(820 + M, 1210 - M, 600 + M, 80, 'boutique');
  row(390 + M, 780 - M, 700, 900 - M - 700);
  row(820 + M, 1210 - M, 700, 900 - M - 700);
  // sud
  row(M, 330 - M, 950 + M, MAP_H - 950 - 2 * M);
  row(390 + M, 1210 - M, 950 + M, MAP_H - 950 - 2 * M);
  // stade (est)
  add({ x: 1300, y: 630, w: 270, h: 240 }, 'stade', 'Stade Municipal');
  row(1270 + M, MAP_W - M, 950 + M, MAP_H - 950 - 2 * M);

  const zones: Zone[] = [
    { id: 'place', name: 'Place de la Mairie', x: 390, y: 200, w: 820, h: 320 },
    { id: 'parvis', name: 'Parvis de la Mairie', x: 660, y: 300, w: 280, h: 70 },
    { id: 'parc', name: 'Parc Jean-Moulin', x: 0, y: 600, w: 330, h: 300 },
    { id: 'stade', name: 'Abords du stade', x: 1270, y: 600, w: 330, h: 300 },
  ];
  const obstacles: Rect[] = [
    { x: 785, y: 425, w: 30, h: 30 }, // fontaine
  ];
  const trees: Vec[] = [];
  for (let x = 420; x <= 1180; x += 76) {
    if (x > 640 && x < 960) continue;
    trees.push({ x, y: 222 }, { x, y: 500 });
  }
  for (let i = 0; i < 26; i++) trees.push({ x: rng.range(25, 305), y: rng.range(625, 875) });
  const exits: Vec[] = [
    { x: 8, y: 560 }, { x: MAP_W - 8, y: 560 }, { x: 8, y: 175 }, { x: MAP_W - 8, y: 175 }, { x: 8, y: 925 }, { x: MAP_W - 8, y: 925 },
    { x: 360, y: 8 }, { x: 360, y: MAP_H - 8 }, { x: 1240, y: 8 }, { x: 1240, y: MAP_H - 8 },
  ];
  return { roads, buildings, shops, zones, obstacles, trees, exits };
}

export function shade(c: number, k: number): number {
  const r = Math.min(255, Math.round(((c >> 16) & 255) * k));
  const g = Math.min(255, Math.round(((c >> 8) & 255) * k));
  const b = Math.min(255, Math.round((c & 255) * k));
  return (r << 16) | (g << 8) | b;
}
