import type { Vec2 } from '../core/math';
import type { Formation } from './types';

/**
 * Calcule les positions locales (x latéral, z avant) des membres d’une formation.
 * Le chef (index 0) est placé derrière le dispositif sauf en colonne/coin.
 */
export function formationOffsets(formation: Formation, n: number): Vec2[] {
  const out: Vec2[] = [];
  const sp = 1.25;
  if (n <= 0) return out;
  switch (formation) {
    case 'line': {
      out.push({ x: 0, z: -2.2 });
      const m = n - 1;
      for (let i = 0; i < m; i++) out.push({ x: (i - (m - 1) / 2) * sp, z: 0 });
      break;
    }
    case 'double': {
      out.push({ x: 0, z: -3.2 });
      const m = n - 1;
      const front = Math.ceil(m / 2);
      for (let i = 0; i < m; i++) {
        const row = i < front ? 0 : 1;
        const k = row === 0 ? i : i - front;
        const cnt = row === 0 ? front : m - front;
        out.push({ x: (k - (cnt - 1) / 2) * sp * 1.15 + (row ? sp * 0.5 : 0), z: row ? -1.4 : 0 });
      }
      break;
    }
    case 'column': {
      for (let i = 0; i < n; i++) out.push({ x: (i % 2 === 0 ? -0.6 : 0.6), z: -Math.floor(i / 2) * 1.5 });
      break;
    }
    case 'wedge': {
      out.push({ x: 0, z: 0 });
      for (let i = 1; i < n; i++) {
        const k = Math.ceil(i / 2);
        const side = i % 2 === 0 ? 1 : -1;
        out.push({ x: side * k * 1.1, z: -k * 1.2 });
      }
      break;
    }
    case 'circle': {
      out.push({ x: 0, z: 0 });
      const m = n - 1;
      const r = Math.max(2.2, (m * sp) / (Math.PI * 2));
      for (let i = 0; i < m; i++) {
        const a = (i / m) * Math.PI * 2;
        out.push({ x: Math.sin(a) * r, z: Math.cos(a) * r });
      }
      break;
    }
    case 'spread': {
      out.push({ x: 0, z: -2 });
      const m = n - 1;
      for (let i = 0; i < m; i++) out.push({ x: (i - (m - 1) / 2) * 4.5, z: (i % 2) * -2 });
      break;
    }
  }
  return out;
}

/** Transforme un offset local en position monde selon le cap (rotation Y). */
export function localToWorld(anchor: Vec2, heading: number, off: Vec2): Vec2 {
  const s = Math.sin(heading);
  const c = Math.cos(heading);
  // avant = (sin h, cos h) ; droite = (cos h, -sin h)
  return { x: anchor.x + off.z * s + off.x * c, z: anchor.z + off.z * c - off.x * s };
}
