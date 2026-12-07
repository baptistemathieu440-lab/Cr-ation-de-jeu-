import type { Rect, Vec2 } from '../core/math';
import type { CityMap } from './map';

/**
 * Grille de navigation (cellules de CELL mètres) + A* avec tas binaire,
 * lissage de chemin par lignes de vue. Deux grilles : piétons et véhicules (obstacles gonflés).
 */
export const CELL = 2;

export class NavGrid {
  readonly size: number;
  readonly half: number;
  readonly blocked: Uint8Array;
  private gScore: Float32Array;
  private parent: Int32Array;
  private closed: Uint32Array;
  private openStamp: Uint32Array;
  private stamp = 1;
  private heap: Int32Array;
  private heapF: Float32Array;

  constructor(map: CityMap, inflate: number, extra: Rect[] = []) {
    this.half = map.half;
    this.size = Math.ceil((map.half * 2) / CELL);
    const n = this.size * this.size;
    this.blocked = new Uint8Array(n);
    this.gScore = new Float32Array(n);
    this.parent = new Int32Array(n);
    this.closed = new Uint32Array(n);
    this.openStamp = new Uint32Array(n);
    this.heap = new Int32Array(n);
    this.heapF = new Float32Array(n);
    for (const b of map.buildings) this.blockRect(b.rect, inflate);
    for (const o of map.obstacles) this.blockRect(o, inflate);
    for (const o of extra) this.blockRect(o, inflate);
  }

  blockRect(r: Rect, inflate: number, value = 1): void {
    const c0 = this.toCell(r.minX - inflate, r.minZ - inflate);
    const c1 = this.toCell(r.maxX + inflate, r.maxZ + inflate);
    for (let cz = c0.cz; cz <= c1.cz; cz++) {
      for (let cx = c0.cx; cx <= c1.cx; cx++) {
        if (cx < 0 || cz < 0 || cx >= this.size || cz >= this.size) continue;
        // ne bloque que si le centre de la cellule est dans le rect gonflé
        const wx = this.cellX(cx);
        const wz = this.cellZ(cz);
        if (wx >= r.minX - inflate && wx <= r.maxX + inflate && wz >= r.minZ - inflate && wz <= r.maxZ + inflate) {
          this.blocked[cz * this.size + cx] = value;
        }
      }
    }
  }

  toCell(x: number, z: number) {
    return { cx: Math.floor((x + this.half) / CELL), cz: Math.floor((z + this.half) / CELL) };
  }
  cellX(cx: number) {
    return -this.half + (cx + 0.5) * CELL;
  }
  cellZ(cz: number) {
    return -this.half + (cz + 0.5) * CELL;
  }

  isWalkable(x: number, z: number): boolean {
    const { cx, cz } = this.toCell(x, z);
    if (cx < 0 || cz < 0 || cx >= this.size || cz >= this.size) return false;
    return this.blocked[cz * this.size + cx] === 0;
  }

  private walkableCell(cx: number, cz: number): boolean {
    if (cx < 0 || cz < 0 || cx >= this.size || cz >= this.size) return false;
    return this.blocked[cz * this.size + cx] === 0;
  }

  /** Cellule libre la plus proche (recherche en spirale) */
  nearestWalkable(x: number, z: number, maxRadius = 12): Vec2 | null {
    const { cx, cz } = this.toCell(x, z);
    if (this.walkableCell(cx, cz)) return { x, z };
    for (let r = 1; r <= maxRadius; r++) {
      let best: Vec2 | null = null;
      let bestD = Infinity;
      for (let dz = -r; dz <= r; dz++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.abs(dx) !== r && Math.abs(dz) !== r) continue;
          if (!this.walkableCell(cx + dx, cz + dz)) continue;
          const wx = this.cellX(cx + dx);
          const wz = this.cellZ(cz + dz);
          const d = (wx - x) ** 2 + (wz - z) ** 2;
          if (d < bestD) {
            bestD = d;
            best = { x: wx, z: wz };
          }
        }
      }
      if (best) return best;
    }
    return null;
  }

  /** Ligne de vue sur la grille (DDA simple par échantillonnage) */
  lineOfSight(a: Vec2, b: Vec2): boolean {
    const d = Math.hypot(b.x - a.x, b.z - a.z);
    const steps = Math.ceil(d / (CELL * 0.5));
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      if (!this.isWalkable(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t)) return false;
    }
    return true;
  }

  /** A* 8-connexe. Retourne une liste de points lissée (sans le point de départ) ou null. */
  findPath(from: Vec2, to: Vec2, maxIter = 20000): Vec2[] | null {
    const start = this.nearestWalkable(from.x, from.z, 8);
    const goal = this.nearestWalkable(to.x, to.z, 10);
    if (!start || !goal) return null;
    if (this.lineOfSight(start, goal)) return [goal];
    const S = this.size;
    const s = this.toCell(start.x, start.z);
    const g = this.toCell(goal.x, goal.z);
    const startIdx = s.cz * S + s.cx;
    const goalIdx = g.cz * S + g.cx;
    this.stamp++;
    if (this.stamp > 0xfffffff0) {
      this.closed.fill(0);
      this.openStamp.fill(0);
      this.stamp = 1;
    }
    const stamp = this.stamp;
    let heapLen = 0;
    const push = (idx: number, f: number) => {
      let i = heapLen++;
      this.heap[i] = idx;
      this.heapF[i] = f;
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (this.heapF[p] <= this.heapF[i]) break;
        const ti = this.heap[p], tf = this.heapF[p];
        this.heap[p] = this.heap[i];
        this.heapF[p] = this.heapF[i];
        this.heap[i] = ti;
        this.heapF[i] = tf;
        i = p;
      }
    };
    const pop = (): number => {
      const top = this.heap[0];
      heapLen--;
      if (heapLen > 0) {
        this.heap[0] = this.heap[heapLen];
        this.heapF[0] = this.heapF[heapLen];
        let i = 0;
        for (;;) {
          const l = i * 2 + 1;
          const r = l + 1;
          let m = i;
          if (l < heapLen && this.heapF[l] < this.heapF[m]) m = l;
          if (r < heapLen && this.heapF[r] < this.heapF[m]) m = r;
          if (m === i) break;
          const ti = this.heap[m], tf = this.heapF[m];
          this.heap[m] = this.heap[i];
          this.heapF[m] = this.heapF[i];
          this.heap[i] = ti;
          this.heapF[i] = tf;
          i = m;
        }
      }
      return top;
    };
    const h = (cx: number, cz: number) => {
      const dx = Math.abs(cx - g.cx);
      const dz = Math.abs(cz - g.cz);
      return (dx + dz + (Math.SQRT2 - 2) * Math.min(dx, dz)) * 1.001;
    };
    this.gScore[startIdx] = 0;
    this.openStamp[startIdx] = stamp;
    this.parent[startIdx] = -1;
    push(startIdx, h(s.cx, s.cz));
    let iter = 0;
    let found = false;
    while (heapLen > 0 && iter++ < maxIter) {
      const cur = pop();
      if (cur === goalIdx) {
        found = true;
        break;
      }
      if (this.closed[cur] === stamp) continue;
      this.closed[cur] = stamp;
      const cx = cur % S;
      const cz = (cur / S) | 0;
      for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dz) continue;
          const nx = cx + dx;
          const nz = cz + dz;
          if (!this.walkableCell(nx, nz)) continue;
          if (dx && dz && (!this.walkableCell(cx + dx, cz) || !this.walkableCell(cx, cz + dz))) continue; // pas de coupe de coin
          const ni = nz * S + nx;
          if (this.closed[ni] === stamp) continue;
          const ng = this.gScore[cur] + (dx && dz ? Math.SQRT2 : 1);
          if (this.openStamp[ni] !== stamp || ng < this.gScore[ni]) {
            this.openStamp[ni] = stamp;
            this.gScore[ni] = ng;
            this.parent[ni] = cur;
            push(ni, ng + h(nx, nz));
          }
        }
      }
    }
    if (!found) return null;
    const cells: Vec2[] = [];
    let c = goalIdx;
    while (c !== -1 && c !== startIdx) {
      cells.push({ x: this.cellX(c % S), z: this.cellZ((c / S) | 0) });
      c = this.parent[c];
    }
    cells.reverse();
    if (cells.length) cells[cells.length - 1] = goal;
    // lissage par ligne de vue
    const out: Vec2[] = [];
    let anchor = start;
    let i = 0;
    while (i < cells.length) {
      let j = cells.length - 1;
      while (j > i && !this.lineOfSight(anchor, cells[j])) j--;
      out.push(cells[j]);
      anchor = cells[j];
      i = j + 1;
    }
    return out;
  }
}

/** Hachage spatial pour requêtes de voisinage O(1) */
export class SpatialHash<T extends { x: number; z: number }> {
  private cells = new Map<number, T[]>();
  constructor(private cellSize: number) {}

  private key(cx: number, cz: number) {
    return ((cx + 1000) << 11) | (cz + 1000);
  }

  clear() {
    for (const arr of this.cells.values()) arr.length = 0;
  }

  insert(item: T) {
    const k = this.key(Math.floor(item.x / this.cellSize), Math.floor(item.z / this.cellSize));
    let arr = this.cells.get(k);
    if (!arr) {
      arr = [];
      this.cells.set(k, arr);
    }
    arr.push(item);
  }

  query(x: number, z: number, radius: number, out: T[]): T[] {
    out.length = 0;
    const r2 = radius * radius;
    const c0x = Math.floor((x - radius) / this.cellSize);
    const c1x = Math.floor((x + radius) / this.cellSize);
    const c0z = Math.floor((z - radius) / this.cellSize);
    const c1z = Math.floor((z + radius) / this.cellSize);
    for (let cz = c0z; cz <= c1z; cz++) {
      for (let cx = c0x; cx <= c1x; cx++) {
        const arr = this.cells.get(this.key(cx, cz));
        if (!arr) continue;
        for (const it of arr) {
          const dx = it.x - x;
          const dz = it.z - z;
          if (dx * dx + dz * dz <= r2) out.push(it);
        }
      }
    }
    return out;
  }
}
