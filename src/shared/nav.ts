import type { Rect, Vec } from './geom';

/** Grille de navigation + A* (8 directions, tas binaire) avec lissage par ligne de vue. */
export class NavGrid {
  readonly cols: number;
  readonly rows: number;
  readonly blocked: Uint8Array;
  private g: Float32Array;
  private parent: Int32Array;
  private closed: Uint32Array;
  private seen: Uint32Array;
  private heap: Int32Array;
  private heapF: Float32Array;
  private stamp = 1;

  constructor(readonly w: number, readonly h: number, readonly cell: number, rects: Rect[], inflate: number) {
    this.cols = Math.ceil(w / cell);
    this.rows = Math.ceil(h / cell);
    const n = this.cols * this.rows;
    this.blocked = new Uint8Array(n);
    this.g = new Float32Array(n);
    this.parent = new Int32Array(n);
    this.closed = new Uint32Array(n);
    this.seen = new Uint32Array(n);
    this.heap = new Int32Array(n * 2);
    this.heapF = new Float32Array(n * 2);
    for (const r of rects) {
      for (let cy = 0; cy < this.rows; cy++) {
        const y = (cy + 0.5) * cell;
        if (y < r.y - inflate || y > r.y + r.h + inflate) continue;
        for (let cx = 0; cx < this.cols; cx++) {
          const x = (cx + 0.5) * cell;
          if (x >= r.x - inflate && x <= r.x + r.w + inflate) this.blocked[cy * this.cols + cx] = 1;
        }
      }
    }
  }

  private free(cx: number, cy: number) {
    return cx >= 0 && cy >= 0 && cx < this.cols && cy < this.rows && this.blocked[cy * this.cols + cx] === 0;
  }
  walkable(x: number, y: number) {
    return this.free(Math.floor(x / this.cell), Math.floor(y / this.cell));
  }

  nearestFree(x: number, y: number, maxR = 10): Vec | null {
    const cx = Math.floor(x / this.cell);
    const cy = Math.floor(y / this.cell);
    if (this.free(cx, cy)) return { x, y };
    for (let r = 1; r <= maxR; r++) {
      let best: Vec | null = null;
      let bd = Infinity;
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
          if (!this.free(cx + dx, cy + dy)) continue;
          const px = (cx + dx + 0.5) * this.cell;
          const py = (cy + dy + 0.5) * this.cell;
          const d = (px - x) ** 2 + (py - y) ** 2;
          if (d < bd) {
            bd = d;
            best = { x: px, y: py };
          }
        }
      }
      if (best) return best;
    }
    return null;
  }

  lineOfSight(a: Vec, b: Vec) {
    const d = Math.hypot(b.x - a.x, b.y - a.y);
    const steps = Math.ceil(d / (this.cell * 0.5));
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      if (!this.walkable(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t)) return false;
    }
    return true;
  }

  /** Chemin lissé (sans le point de départ), ou null si impossible */
  findPath(from: Vec, to: Vec, maxIter = 12000): Vec[] | null {
    const s = this.nearestFree(from.x, from.y, 6);
    const e = this.nearestFree(to.x, to.y, 12);
    if (!s || !e) return null;
    if (this.lineOfSight(s, e)) return [e];
    const C = this.cols;
    const sx = Math.floor(s.x / this.cell), sy = Math.floor(s.y / this.cell);
    const ex = Math.floor(e.x / this.cell), ey = Math.floor(e.y / this.cell);
    const start = sy * C + sx;
    const goal = ey * C + ex;
    const stamp = ++this.stamp;
    let len = 0;
    const heap = this.heap, hf = this.heapF;
    const push = (i: number, f: number) => {
      let k = len++;
      heap[k] = i;
      hf[k] = f;
      while (k > 0) {
        const p = (k - 1) >> 1;
        if (hf[p] <= hf[k]) break;
        [heap[p], heap[k]] = [heap[k], heap[p]];
        [hf[p], hf[k]] = [hf[k], hf[p]];
        k = p;
      }
    };
    const pop = () => {
      const top = heap[0];
      len--;
      if (len > 0) {
        heap[0] = heap[len];
        hf[0] = hf[len];
        let k = 0;
        for (;;) {
          const l = 2 * k + 1, r = l + 1;
          let m = k;
          if (l < len && hf[l] < hf[m]) m = l;
          if (r < len && hf[r] < hf[m]) m = r;
          if (m === k) break;
          [heap[m], heap[k]] = [heap[k], heap[m]];
          [hf[m], hf[k]] = [hf[k], hf[m]];
          k = m;
        }
      }
      return top;
    };
    const hcost = (x: number, y: number) => {
      const dx = Math.abs(x - ex), dy = Math.abs(y - ey);
      return dx + dy + (Math.SQRT2 - 2) * Math.min(dx, dy);
    };
    this.g[start] = 0;
    this.seen[start] = stamp;
    this.parent[start] = -1;
    push(start, hcost(sx, sy));
    let found = false;
    let iter = 0;
    while (len > 0 && iter++ < maxIter && len < heap.length - 16) {
      const cur = pop();
      if (cur === goal) {
        found = true;
        break;
      }
      if (this.closed[cur] === stamp) continue;
      this.closed[cur] = stamp;
      const cx = cur % C, cy = (cur / C) | 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const nx = cx + dx, ny = cy + dy;
          if (!this.free(nx, ny)) continue;
          if (dx && dy && (!this.free(cx + dx, cy) || !this.free(cx, cy + dy))) continue;
          const ni = ny * C + nx;
          if (this.closed[ni] === stamp) continue;
          const ng = this.g[cur] + (dx && dy ? Math.SQRT2 : 1);
          if (this.seen[ni] !== stamp || ng < this.g[ni]) {
            this.seen[ni] = stamp;
            this.g[ni] = ng;
            this.parent[ni] = cur;
            push(ni, ng + hcost(nx, ny));
          }
        }
      }
    }
    if (!found) return null;
    const raw: Vec[] = [];
    for (let c = goal; c !== -1 && c !== start; c = this.parent[c]) raw.push({ x: ((c % C) + 0.5) * this.cell, y: (((c / C) | 0) + 0.5) * this.cell });
    raw.reverse();
    raw[raw.length - 1] = e;
    // lissage
    const out: Vec[] = [];
    let anchor = s;
    let i = 0;
    while (i < raw.length) {
      let j = raw.length - 1;
      while (j > i && !this.lineOfSight(anchor, raw[j])) j--;
      out.push(raw[j]);
      anchor = raw[j];
      i = j + 1;
    }
    return out;
  }
}
