import { rect, type Rect, type Vec2 } from '../core/math';
import { Rng } from '../core/rng';

/**
 * Description logique de la carte « Valmont – Centre » (indépendante du rendu).
 * Le rendu 3D (render/CityBuilder) et la navigation (sim/navgrid) lisent tous deux ces données.
 * Convention : x = est/ouest, z = nord(-)/sud(+), unités en mètres.
 */

export type BuildingStyle = 'haussmann' | 'modern' | 'brick' | 'office' | 'public';

export interface Building {
  id: number;
  rect: Rect;
  height: number;
  style: BuildingStyle;
  /** Rez-de-chaussée commercial donnant sur une rue (pour le rendu + vandalisme) */
  shopFront?: { side: 'n' | 's' | 'e' | 'w'; name: string };
}

export interface Road {
  rect: Rect;
  horizontal: boolean;
  width: number;
  name: string;
}

export interface Zone {
  id: string;
  name: string;
  rect: Rect;
  kind: 'plaza' | 'protected' | 'staging' | 'park' | 'fanzone' | 'perimeter';
}

export interface Shop {
  id: number;
  buildingId: number;
  name: string;
  /** Point sur le trottoir devant la vitrine */
  front: Vec2;
  side: 'n' | 's' | 'e' | 'w';
  damage: number; // 0..1
}

export interface PropInstance {
  kind: 'lamp' | 'tree' | 'bench' | 'bin' | 'bollard' | 'busstop' | 'kiosk' | 'fountain' | 'statue' | 'barrier' | 'planter';
  x: number;
  z: number;
  rot: number;
}

export interface CityMap {
  name: string;
  half: number; // demi-taille de la carte
  roads: Road[];
  sidewalks: Rect[];
  buildings: Building[];
  zones: Zone[];
  shops: Shop[];
  props: PropInstance[];
  /** obstacles bloquants supplémentaires (grilles, fontaine...) */
  obstacles: Rect[];
  /** entrées / sorties de la carte (bord de rues) */
  exits: Vec2[];
  /** grille de la préfecture (portail) */
  gate: Rect;
}

const SHOP_NAMES = [
  'Boulangerie Martin', 'Café du Centre', 'Pharmacie Centrale', 'Librairie Page 9', 'Banque Régionale',
  'Opticien Lumière', 'Fleuriste Iris', 'Tabac-Presse', 'Bistrot Valmont', 'Boutique Mode 22',
  'Électroménager Duval', 'Supérette Proxi', 'Brasserie de la Place', 'Agence Immobilière', 'Pâtisserie Sucre',
  'Restaurant Le Square', 'Téléphonie Plus', 'Chaussures Pas à Pas', 'Banque Populaire du Nord', 'Galerie d\'Art',
];

export function buildValmontMap(seed = 1337): CityMap {
  const rng = new Rng(seed);
  const half = 130;
  const roads: Road[] = [];
  const hRoads = [
    { z: -80, w: 12, name: 'Rue Victor-Hugo' },
    { z: 0, w: 22, name: 'Boulevard de la République' },
    { z: 80, w: 12, name: 'Rue des Tanneurs' },
  ];
  const vRoads = [
    { x: -100, w: 12, name: 'Rue Pasteur' },
    { x: -40, w: 14, name: 'Avenue Jean-Jaurès' },
    { x: 40, w: 14, name: 'Avenue Gambetta' },
    { x: 100, w: 12, name: 'Rue de la Gare' },
  ];
  for (const r of hRoads) roads.push({ rect: rect(-half, r.z - r.w / 2, half, r.z + r.w / 2), horizontal: true, width: r.w, name: r.name });
  for (const r of vRoads) roads.push({ rect: rect(r.x - r.w / 2, -half, r.x + r.w / 2, half), horizontal: false, width: r.w, name: r.name });

  const SW = 4; // largeur trottoir
  // Bornes des îlots
  const xs: [number, number][] = [];
  const xEdges = [-half, ...vRoads.flatMap((r) => [r.x - r.w / 2, r.x + r.w / 2]), half];
  for (let i = 0; i < xEdges.length; i += 2) xs.push([xEdges[i], xEdges[i + 1]]);
  const zs: [number, number][] = [];
  const zEdges = [-half, ...hRoads.flatMap((r) => [r.z - r.w / 2, r.z + r.w / 2]), half];
  for (let i = 0; i < zEdges.length; i += 2) zs.push([zEdges[i], zEdges[i + 1]]);

  const sidewalks: Rect[] = [];
  const buildings: Building[] = [];
  const zones: Zone[] = [];
  const shops: Shop[] = [];
  const props: PropInstance[] = [];
  const obstacles: Rect[] = [];

  // Zones spéciales
  const plaza = rect(-33, -30, 33, 30);
  const prefBlock = rect(-33, -74, 33, -30);
  const staging = rect(-33, 30, 33, 74);
  const park = rect(-94, 11, -47, 74);
  zones.push({ id: 'plaza', name: "Place de l'Hôtel-de-Ville", rect: plaza, kind: 'plaza' });
  zones.push({ id: 'prefecture', name: 'Préfecture', rect: rect(-26, -72, 26, -40), kind: 'protected' });
  zones.push({ id: 'prefcourt', name: 'Cour de la Préfecture', rect: rect(-22, -50, 22, -41), kind: 'protected' });
  zones.push({ id: 'vip', name: 'Tribune officielle', rect: rect(-10, -30, 10, -17), kind: 'protected' });
  zones.push({ id: 'staging', name: 'Zone de regroupement (PC)', rect: rect(-30, 38, 30, 72), kind: 'staging' });
  zones.push({ id: 'park', name: 'Parc Montclair', rect: park, kind: 'park' });
  zones.push({ id: 'shopping', name: 'Rue commerçante (bd est)', rect: rect(47, -15, 130, 15), kind: 'perimeter' });
  zones.push({ id: 'eastblock', name: 'Quartier des Tanneurs', rect: rect(47, 50, 130, 130), kind: 'perimeter' });

  let bid = 0;
  for (const [x0, x1] of xs) {
    for (const [z0, z1] of zs) {
      const block = rect(x0, z0, x1, z1);
      const center = { x: (x0 + x1) / 2, z: (z0 + z1) / 2 };
      // trottoirs en bordure d'îlot (sauf bords de carte)
      sidewalks.push(block);
      const inner = rect(x0 + (x0 > -half ? SW : 0), z0 + (z0 > -half ? SW : 0), x1 - (x1 < half ? SW : 0), z1 - (z1 < half ? SW : 0));

      const isCenterCol = center.x > -40 && center.x < 40;
      if (isCenterCol && center.z < 0 && center.z > -80) {
        // îlot de la préfecture : bâtiment public + cour clôturée ; place devant
        buildings.push({ id: bid++, rect: rect(-22, -70, 22, -50), height: 22, style: 'public' });
        buildings.push({ id: bid++, rect: rect(-30, -70, -22, -42), height: 16, style: 'public' });
        buildings.push({ id: bid++, rect: rect(22, -70, 30, -42), height: 16, style: 'public' });
        continue;
      }
      if (isCenterCol && center.z > 0 && center.z < 80) continue; // place + zone de regroupement (ouvert)
      if (center.x > -100 && center.x < -40 && center.z > 0 && center.z < 80) continue; // parc

      // îlot bâti : lots en périphérie
      const w = inner.maxX - inner.minX;
      const d = inner.maxZ - inner.minZ;
      const depth = Math.min(16, d / 2, w / 2);
      // façades nord & sud
      const makeRow = (r: Rect, along: 'x' | 'z', side: 'n' | 's' | 'e' | 'w') => {
        const total = along === 'x' ? r.maxX - r.minX : r.maxZ - r.minZ;
        let pos = 0;
        while (pos < total - 4) {
          let lw = rng.range(9, 17);
          if (total - pos - lw < 8) lw = total - pos;
          const lr =
            along === 'x'
              ? rect(r.minX + pos, r.minZ, r.minX + pos + lw, r.maxZ)
              : rect(r.minX, r.minZ + pos, r.maxX, r.minZ + pos + lw);
          const style = rng.weighted<BuildingStyle>(['haussmann', 'modern', 'brick', 'office'], [5, 2, 2, 1]);
          const height = style === 'office' ? rng.range(24, 40) : style === 'haussmann' ? rng.range(16, 22) : rng.range(10, 20);
          const b: Building = { id: bid++, rect: lr, height, style };
          // commerces : rez-de-chaussée sur le boulevard et les avenues principales
          const facesBoulevard = (side === 's' && Math.abs(r.maxZ - -15) < 0.1) || (side === 'n' && Math.abs(r.minZ - 15) < 0.1);
          const facesAvenue = (side === 'e' && Math.abs(r.maxX - -51) < 0.1) || (side === 'w' && Math.abs(r.minX - 51) < 0.1);
          if ((facesBoulevard || (facesAvenue && rng.chance(0.6))) && lw > 7) {
            const name = SHOP_NAMES[shops.length % SHOP_NAMES.length];
            b.shopFront = { side, name };
            const cx = (lr.minX + lr.maxX) / 2;
            const cz = (lr.minZ + lr.maxZ) / 2;
            const front =
              side === 's' ? { x: cx, z: lr.maxZ + 1.6 } : side === 'n' ? { x: cx, z: lr.minZ - 1.6 } : side === 'e' ? { x: lr.maxX + 1.6, z: cz } : { x: lr.minX - 1.6, z: cz };
            shops.push({ id: shops.length, buildingId: b.id, name, front, side, damage: 0 });
          }
          buildings.push(b);
          pos += lw;
        }
      };
      makeRow(rect(inner.minX, inner.minZ, inner.maxX, inner.minZ + depth), 'x', 'n');
      makeRow(rect(inner.minX, inner.maxZ - depth, inner.maxX, inner.maxZ), 'x', 's');
      if (d - 2 * depth > 6) {
        makeRow(rect(inner.minX, inner.minZ + depth, inner.minX + depth, inner.maxZ - depth), 'z', 'w');
        makeRow(rect(inner.maxX - depth, inner.minZ + depth, inner.maxX, inner.maxZ - depth), 'z', 'e');
        // cœur d'îlot : bâtiment bas (cours/ateliers) – bloque la navigation
        if (w - 2 * depth > 4) {
          buildings.push({ id: bid++, rect: rect(inner.minX + depth, inner.minZ + depth, inner.maxX - depth, inner.maxZ - depth), height: 6, style: 'brick' });
        }
      }
    }
  }

  // Fontaine + statue sur la place
  obstacles.push(rect(-4, 14, 4, 22)); // fontaine
  props.push({ kind: 'fountain', x: 0, z: 18, rot: 0 });
  props.push({ kind: 'statue', x: 0, z: -24, rot: 0 });
  obstacles.push(rect(-1.5, -25.5, 1.5, -22.5));

  // Grille de la préfecture (z = -40) avec portail central
  const gate = rect(-5, -41, 5, -39);
  obstacles.push(rect(-30, -41, -5, -39.6));
  obstacles.push(rect(5, -41, 30, -39.6));

  // Lampadaires le long des trottoirs
  for (const r of hRoads) {
    for (let x = -half + 8; x < half; x += 18) {
      if (vRoads.some((v) => Math.abs(x - v.x) < v.w / 2 + 3)) continue;
      props.push({ kind: 'lamp', x, z: r.z - r.w / 2 - 0.8, rot: 0 });
      props.push({ kind: 'lamp', x: x + 9, z: r.z + r.w / 2 + 0.8, rot: Math.PI });
    }
  }
  for (const r of vRoads) {
    for (let z = -half + 8; z < half; z += 18) {
      if (hRoads.some((h) => Math.abs(z - h.z) < h.w / 2 + 3)) continue;
      props.push({ kind: 'lamp', x: r.x - r.w / 2 - 0.8, z, rot: Math.PI / 2 });
      props.push({ kind: 'lamp', x: r.x + r.w / 2 + 0.8, z: z + 9, rot: -Math.PI / 2 });
    }
  }
  // Arbres d'alignement sur le boulevard + lampadaires de la place
  for (let x = -half + 4; x < half; x += 12) {
    if (vRoads.some((v) => Math.abs(x - v.x) < v.w / 2 + 4)) continue;
    if (x > -33 && x < 33) continue;
    props.push({ kind: 'tree', x, z: -11 - 2.2, rot: rng.range(0, 6) });
    props.push({ kind: 'tree', x: x + 6, z: 11 + 2.2, rot: rng.range(0, 6) });
  }
  for (const [x, z] of [[-28, -26], [28, -26], [-28, 26], [28, 26], [-14, -26], [14, -26], [-28, 6], [28, -6]]) {
    props.push({ kind: 'lamp', x, z, rot: 0 });
  }
  // Parc : arbres, bancs, allées
  for (let i = 0; i < 70; i++) {
    const x = rng.range(park.minX + 3, park.maxX - 3);
    const z = rng.range(park.minZ + 3, park.maxZ - 3);
    if (Math.abs(x - -70) < 3 || Math.abs(z - 42) < 3) continue; // allées
    props.push({ kind: 'tree', x, z, rot: rng.range(0, 6) });
  }
  for (let i = 0; i < 8; i++) props.push({ kind: 'bench', x: -70 + 2.2, z: 18 + i * 7, rot: -Math.PI / 2 });
  // Bancs + jardinières de la place
  for (const x of [-20, -10, 10, 20]) {
    props.push({ kind: 'bench', x, z: 28, rot: Math.PI });
    props.push({ kind: 'planter', x, z: -28, rot: 0 });
  }
  // Mobilier : poubelles, abribus, kiosque, potelets
  for (let x = -120; x < 120; x += 23) {
    if (x > -40 && x < 40) continue;
    props.push({ kind: 'bin', x: x + 3, z: 11 + 0.6, rot: 0 });
    props.push({ kind: 'bin', x: x - 5, z: -11 - 0.6, rot: 0 });
  }
  props.push({ kind: 'busstop', x: 70, z: 12.6, rot: Math.PI });
  props.push({ kind: 'busstop', x: -70, z: -12.6, rot: 0 });
  props.push({ kind: 'kiosk', x: 25, z: 12, rot: 0 });
  for (let x = -32; x <= 32; x += 3) {
    if (Math.abs(x) < 8) continue;
    props.push({ kind: 'bollard', x, z: 36, rot: 0 });
  }

  const exits: Vec2[] = [
    { x: -half + 2, z: 0 }, { x: half - 2, z: 0 }, { x: -half + 2, z: -80 }, { x: half - 2, z: -80 },
    { x: -half + 2, z: 80 }, { x: half - 2, z: 80 }, { x: -40, z: -half + 2 }, { x: 40, z: -half + 2 },
    { x: -40, z: half - 2 }, { x: 40, z: half - 2 }, { x: -100, z: half - 2 }, { x: 100, z: -half + 2 },
  ];

  void prefBlock;
  void staging;
  return { name: 'Valmont – Centre-ville', half, roads, sidewalks, buildings, zones, shops, props, obstacles, exits, gate };
}

export function zoneById(map: CityMap, id: string): Zone | undefined {
  return map.zones.find((z) => z.id === id);
}
