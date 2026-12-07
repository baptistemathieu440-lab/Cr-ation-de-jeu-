export interface Vec {
  x: number;
  y: number;
}
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export const dist = (ax: number, ay: number, bx: number, by: number) => Math.hypot(bx - ax, by - ay);
export const inRect = (r: Rect, x: number, y: number, m = 0) => x >= r.x - m && x <= r.x + r.w + m && y >= r.y - m && y <= r.y + r.h + m;
export const rectCenter = (r: Rect): Vec => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });

/** Repousse un cercle hors d'un rectangle ; renvoie true en cas de contact */
export function pushOutOfRect(p: { x: number; y: number }, r: Rect, radius: number): boolean {
  const cx = clamp(p.x, r.x, r.x + r.w);
  const cy = clamp(p.y, r.y, r.y + r.h);
  let dx = p.x - cx;
  let dy = p.y - cy;
  const d2 = dx * dx + dy * dy;
  if (d2 >= radius * radius) return false;
  if (d2 < 1e-6) {
    // centre à l'intérieur : sortie par le bord le plus proche
    const l = p.x - r.x, rr = r.x + r.w - p.x, t = p.y - r.y, b = r.y + r.h - p.y;
    const m = Math.min(l, rr, t, b);
    if (m === l) p.x = r.x - radius;
    else if (m === rr) p.x = r.x + r.w + radius;
    else if (m === t) p.y = r.y - radius;
    else p.y = r.y + r.h + radius;
    return true;
  }
  const d = Math.sqrt(d2);
  dx /= d;
  dy /= d;
  p.x = cx + dx * radius;
  p.y = cy + dy * radius;
  return true;
}

/** Point le long d'une polyligne à l'abscisse curviligne s */
export function pointAlong(path: Vec[], s: number): Vec {
  if (path.length === 1 || s <= 0) return { ...path[0] };
  let rest = s;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1];
    const b = path[i];
    const l = dist(a.x, a.y, b.x, b.y);
    if (rest <= l) {
      const t = rest / l;
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    }
    rest -= l;
  }
  return { ...path[path.length - 1] };
}

export function pathLength(path: Vec[]): number {
  let l = 0;
  for (let i = 1; i < path.length; i++) l += dist(path[i - 1].x, path[i - 1].y, path[i].x, path[i].y);
  return l;
}

/** Direction (vecteur unitaire) de la polyligne à l'abscisse s */
export function dirAlong(path: Vec[], s: number): Vec {
  let rest = s;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1];
    const b = path[i];
    const l = dist(a.x, a.y, b.x, b.y);
    if (rest <= l || i === path.length - 1) return { x: (b.x - a.x) / l, y: (b.y - a.y) / l };
    rest -= l;
  }
  return { x: 1, y: 0 };
}
