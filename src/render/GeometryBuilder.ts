import * as THREE from 'three';

/**
 * Accumulateur de quads → BufferGeometry unique (fusion des bâtiments par matériau
 * pour limiter drastiquement les appels de dessin).
 */
export class GeometryBuilder {
  private pos: number[] = [];
  private nor: number[] = [];
  private uv: number[] = [];
  private col: number[] = [];
  private idx: number[] = [];
  constructor(private withColor = false) {}

  get empty() {
    return this.pos.length === 0;
  }

  /** quad défini par 4 sommets (ordre anti-horaire vu de face) */
  quad(
    a: [number, number, number], b: [number, number, number], c: [number, number, number], d: [number, number, number],
    n: [number, number, number], uv: [number, number, number, number], color?: [number, number, number],
  ) {
    const base = this.pos.length / 3;
    this.pos.push(...a, ...b, ...c, ...d);
    for (let i = 0; i < 4; i++) this.nor.push(...n);
    const [u0, v0, u1, v1] = uv;
    this.uv.push(u0, v0, u1, v0, u1, v1, u0, v1);
    if (this.withColor) {
      const cc = color ?? [1, 1, 1];
      for (let i = 0; i < 4; i++) this.col.push(...cc);
    }
    this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  /**
   * Boîte alignée. uvMode « world » : coordonnées de texture en mètres / (tileW, tileH),
   * avec un décalage (offU, offV) pour casser la répétition.
   */
  box(
    x0: number, y0: number, z0: number, x1: number, y1: number, z1: number,
    opts: { tileW?: number; tileH?: number; offU?: number; offV?: number; top?: GeometryBuilder | null; sides?: boolean; bottom?: boolean; color?: [number, number, number]; topTile?: number } = {},
  ) {
    const tw = opts.tileW ?? 1;
    const th = opts.tileH ?? 1;
    const ou = opts.offU ?? 0;
    const ov = opts.offV ?? 0;
    const col = opts.color;
    if (opts.sides !== false) {
      const h0 = y0 / th + ov;
      const h1 = y1 / th + ov;
      // sud (+z)
      this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], [ou, h0, ou + (x1 - x0) / tw, h1], col);
      // nord (-z)
      this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1], [ou, h0, ou + (x1 - x0) / tw, h1], col);
      // est (+x)
      this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], [ou, h0, ou + (z1 - z0) / tw, h1], col);
      // ouest (-x)
      this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], [ou, h0, ou + (z1 - z0) / tw, h1], col);
    }
    const tb = opts.top === undefined ? this : opts.top;
    if (tb) {
      const tt = opts.topTile ?? 4;
      tb.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0], [x0 / tt, z1 / tt, x1 / tt, z0 / tt], col);
    }
    if (opts.bottom) this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0], [0, 0, 1, 1], col);
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    if (this.withColor) g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return g;
  }
}
