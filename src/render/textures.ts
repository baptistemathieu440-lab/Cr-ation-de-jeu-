import * as THREE from 'three';
import { Rng } from '../core/rng';

/**
 * Textures procédurales générées sur canvas : aucun fichier externe requis,
 * chargement instantané et poids du jeu minimal.
 */

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

function tex(c: HTMLCanvasElement, repeat = true, srgb = true): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

function noise(ctx: CanvasRenderingContext2D, w: number, h: number, rng: Rng, amount: number, size = 1) {
  for (let i = 0; i < (w * h) / (size * size * 3); i++) {
    const v = rng.range(-amount, amount);
    ctx.fillStyle = v > 0 ? `rgba(255,255,255,${v})` : `rgba(0,0,0,${-v})`;
    ctx.fillRect(rng.range(0, w), rng.range(0, h), size, size);
  }
}

const cache = new Map<string, THREE.Texture>();
function cached<T extends THREE.Texture>(key: string, make: () => T): T {
  let t = cache.get(key) as T | undefined;
  if (!t) {
    t = make();
    cache.set(key, t);
  }
  return t;
}

export function disposeTextureCache() {
  for (const t of cache.values()) t.dispose();
  cache.clear();
}

export function asphaltTexture() {
  return cached('asphalt', () => {
    const [c, ctx] = canvas(512, 512);
    const rng = new Rng(11);
    ctx.fillStyle = '#3a3c40';
    ctx.fillRect(0, 0, 512, 512);
    noise(ctx, 512, 512, rng, 0.08, 2);
    noise(ctx, 512, 512, rng, 0.05, 1);
    // réparations / taches
    for (let i = 0; i < 14; i++) {
      ctx.fillStyle = `rgba(${rng.pick(['20,20,22', '60,60,64'])},${rng.range(0.08, 0.2)})`;
      ctx.beginPath();
      ctx.ellipse(rng.range(0, 512), rng.range(0, 512), rng.range(10, 60), rng.range(6, 30), rng.range(0, 3), 0, Math.PI * 2);
      ctx.fill();
    }
    return tex(c);
  });
}

export function sidewalkTexture() {
  return cached('sidewalk', () => {
    const [c, ctx] = canvas(256, 256);
    const rng = new Rng(12);
    ctx.fillStyle = '#8d8a84';
    ctx.fillRect(0, 0, 256, 256);
    noise(ctx, 256, 256, rng, 0.06, 2);
    ctx.strokeStyle = 'rgba(40,40,40,0.35)';
    ctx.lineWidth = 2;
    for (let i = 0; i <= 256; i += 64) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, 256);
      ctx.moveTo(0, i);
      ctx.lineTo(256, i);
      ctx.stroke();
    }
    return tex(c);
  });
}

export function pavingTexture() {
  return cached('paving', () => {
    const [c, ctx] = canvas(512, 512);
    const rng = new Rng(13);
    ctx.fillStyle = '#a49c8e';
    ctx.fillRect(0, 0, 512, 512);
    for (let y = 0; y < 512; y += 32) {
      const off = (y / 32) % 2 ? 24 : 0;
      for (let x = -off; x < 512; x += 48) {
        const l = rng.range(-14, 14);
        ctx.fillStyle = `rgb(${158 + l},${150 + l},${136 + l})`;
        ctx.fillRect(x + 1, y + 1, 46, 30);
      }
    }
    noise(ctx, 512, 512, rng, 0.05, 2);
    return tex(c);
  });
}

export function grassTexture() {
  return cached('grass', () => {
    const [c, ctx] = canvas(256, 256);
    const rng = new Rng(14);
    ctx.fillStyle = '#4f6e35';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 5000; i++) {
      const g = rng.range(80, 140);
      ctx.fillStyle = `rgba(${g * 0.55},${g},${g * 0.4},0.5)`;
      ctx.fillRect(rng.range(0, 256), rng.range(0, 256), 1, rng.range(2, 4));
    }
    return tex(c);
  });
}

export function gravelTexture() {
  return cached('gravel', () => {
    const [c, ctx] = canvas(128, 128);
    const rng = new Rng(15);
    ctx.fillStyle = '#5d5f63';
    ctx.fillRect(0, 0, 128, 128);
    noise(ctx, 128, 128, rng, 0.12, 2);
    return tex(c);
  });
}

export interface FacadeSet {
  map: THREE.Texture;
  emissive: THREE.Texture;
  /** taille d’une travée (m) et d’un étage (m) */
  bay: number;
  floor: number;
  tiles: number;
}

const FACADE_STYLES: Record<string, { wall: string; frame: string; glass: string; bay: number; floor: number; balcony: boolean; stone: boolean }> = {
  haussmann: { wall: '#d6c7a6', frame: '#efe7d2', glass: '#2c3440', bay: 3.2, floor: 3.4, balcony: true, stone: true },
  modern: { wall: '#c9ccd0', frame: '#5f656d', glass: '#33414f', bay: 3.0, floor: 3.1, balcony: false, stone: false },
  brick: { wall: '#9c5b43', frame: '#d9d2c2', glass: '#2a2f36', bay: 2.8, floor: 3.0, balcony: false, stone: false },
  office: { wall: '#7d8a96', frame: '#4a535c', glass: '#3c5266', bay: 2.4, floor: 3.6, balcony: false, stone: false },
  public: { wall: '#e3dccb', frame: '#f4efe2', glass: '#283039', bay: 3.6, floor: 4.4, balcony: true, stone: true },
};

export function facadeTexture(style: string): FacadeSet {
  const st = FACADE_STYLES[style] ?? FACADE_STYLES.haussmann;
  const key = `facade-${style}`;
  const tiles = 8;
  const px = 64;
  const make = () => {
    const rng = new Rng(style.length * 977);
    const [c, ctx] = canvas(tiles * px, tiles * px);
    const [e, ectx] = canvas(tiles * px, tiles * px);
    ctx.fillStyle = st.wall;
    ctx.fillRect(0, 0, c.width, c.height);
    ectx.fillStyle = '#000';
    ectx.fillRect(0, 0, e.width, e.height);
    noise(ctx, c.width, c.height, rng, 0.05, 2);
    if (st.stone) {
      ctx.strokeStyle = 'rgba(0,0,0,0.08)';
      for (let y = 0; y < c.height; y += 16) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(c.width, y);
        ctx.stroke();
      }
    }
    if (style === 'brick') {
      for (let y = 0; y < c.height; y += 6) {
        const off = (y / 6) % 2 ? 6 : 0;
        for (let x = -off; x < c.width; x += 12) {
          ctx.fillStyle = `rgba(0,0,0,${rng.range(0, 0.12)})`;
          ctx.fillRect(x, y, 11, 5);
        }
      }
    }
    for (let ty = 0; ty < tiles; ty++) {
      for (let tx = 0; tx < tiles; tx++) {
        const x0 = tx * px;
        const y0 = ty * px;
        const ww = style === 'office' ? px * 0.84 : px * 0.42;
        const wh = style === 'office' ? px * 0.7 : px * 0.58;
        const wx = x0 + (px - ww) / 2;
        const wy = y0 + px * 0.16;
        // encadrement
        ctx.fillStyle = st.frame;
        ctx.fillRect(wx - 3, wy - 3, ww + 6, wh + 6);
        // vitre avec reflet
        const g = ctx.createLinearGradient(wx, wy, wx + ww, wy + wh);
        g.addColorStop(0, st.glass);
        g.addColorStop(0.5, '#56677a');
        g.addColorStop(1, st.glass);
        ctx.fillStyle = g;
        ctx.fillRect(wx, wy, ww, wh);
        // volets / croisillons
        ctx.fillStyle = st.frame;
        if (style !== 'office') {
          ctx.fillRect(wx + ww / 2 - 1, wy, 2, wh);
          ctx.fillRect(wx, wy + wh * 0.35, ww, 2);
        } else {
          for (let k = 1; k < 3; k++) ctx.fillRect(wx + (ww / 3) * k - 1, wy, 2, wh);
        }
        if (st.balcony && ty % 4 !== 3) {
          ctx.fillStyle = '#1d1d1f';
          ctx.fillRect(wx - 5, wy + wh - 6, ww + 10, 3);
          for (let k = 0; k < ww + 10; k += 4) ctx.fillRect(wx - 5 + k, wy + wh - 6, 1, 9);
        }
        // fenêtres éclairées la nuit (émissif)
        const lit = rng.chance(0.42);
        if (lit) {
          const warm = rng.chance(0.75);
          ectx.fillStyle = warm ? `rgb(${rng.int(220, 255)},${rng.int(170, 205)},${rng.int(95, 140)})` : `rgb(${rng.int(150, 190)},${rng.int(190, 220)},${rng.int(225, 255)})`;
          ectx.fillRect(wx, wy, ww, wh);
          if (rng.chance(0.4)) {
            ectx.fillStyle = 'rgba(0,0,0,0.5)';
            ectx.fillRect(wx, wy, ww * rng.range(0.2, 0.5), wh);
          }
        }
      }
    }
    // corniche entre étages
    ctx.fillStyle = 'rgba(0,0,0,0.12)';
    for (let ty = 0; ty < tiles; ty++) ctx.fillRect(0, ty * px + px - 3, c.width, 3);
    return { map: tex(c), emissive: tex(e) };
  };
  let map = cache.get(key);
  let emissive = cache.get(key + '-e');
  if (!map || !emissive) {
    const set = make();
    map = set.map;
    emissive = set.emissive;
    cache.set(key, map);
    cache.set(key + '-e', emissive);
  }
  return { map, emissive, bay: st.bay, floor: st.floor, tiles };
}

export function shopTexture(seed: number, name: string): THREE.CanvasTexture {
  const [c, ctx] = canvas(512, 160);
  const rng = new Rng(seed * 31 + 7);
  const colors = ['#7a1f2b', '#1f4a7a', '#2d6a3e', '#8a5a14', '#3b3b3b', '#5a2a6a', '#14646a'];
  const col = rng.pick(colors);
  ctx.fillStyle = '#2a2724';
  ctx.fillRect(0, 0, 512, 160);
  // enseigne
  ctx.fillStyle = col;
  ctx.fillRect(0, 0, 512, 40);
  ctx.fillStyle = '#f3ead4';
  ctx.font = 'bold 26px Inter, Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(name.toUpperCase(), 256, 21);
  // vitrine
  const g = ctx.createLinearGradient(0, 40, 0, 160);
  g.addColorStop(0, '#6f8698');
  g.addColorStop(1, '#2c3a46');
  ctx.fillStyle = g;
  ctx.fillRect(16, 48, 340, 108);
  // produits en vitrine
  for (let i = 0; i < 18; i++) {
    ctx.fillStyle = `hsl(${rng.int(0, 360)},45%,${rng.int(35, 70)}%)`;
    ctx.fillRect(rng.range(24, 340), rng.range(110, 150), rng.range(8, 22), rng.range(8, 30));
  }
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  ctx.beginPath();
  ctx.moveTo(40, 48);
  ctx.lineTo(110, 48);
  ctx.lineTo(60, 156);
  ctx.lineTo(16, 156);
  ctx.fill();
  // porte
  ctx.fillStyle = '#1c2228';
  ctx.fillRect(380, 52, 110, 108);
  ctx.fillStyle = '#87a0b2';
  ctx.fillRect(392, 62, 86, 90);
  ctx.strokeStyle = col;
  ctx.lineWidth = 6;
  ctx.strokeRect(16, 48, 340, 108);
  return tex(c, false);
}

export function brokenShopOverlay(): THREE.CanvasTexture {
  return cached('broken', () => {
    const [c, ctx] = canvas(512, 160);
    const rng = new Rng(99);
    ctx.clearRect(0, 0, 512, 160);
    ctx.strokeStyle = 'rgba(230,240,255,0.9)';
    for (let k = 0; k < 4; k++) {
      const cx = rng.range(40, 330);
      const cy = rng.range(70, 140);
      for (let i = 0; i < 12; i++) {
        ctx.lineWidth = rng.range(0.5, 2);
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        const a = rng.range(0, Math.PI * 2);
        ctx.lineTo(cx + Math.cos(a) * rng.range(20, 80), cy + Math.sin(a) * rng.range(15, 60));
        ctx.stroke();
      }
    }
    // tags
    ctx.fillStyle = 'rgba(200,30,40,0.85)';
    ctx.font = 'bold 44px Arial';
    ctx.fillText('#', 420, 130);
    return tex(c, false);
  }) as THREE.CanvasTexture;
}

export function radialTexture(inner: string, outer: string, size = 128): THREE.CanvasTexture {
  const key = `radial-${inner}-${outer}-${size}`;
  return cached(key, () => {
    const [c, ctx] = canvas(size, size);
    const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    g.addColorStop(0, inner);
    g.addColorStop(1, outer);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    return tex(c, false);
  }) as THREE.CanvasTexture;
}

export function smokeTexture(): THREE.CanvasTexture {
  return cached('smoke', () => {
    const [c, ctx] = canvas(128, 128);
    const rng = new Rng(5);
    for (let i = 0; i < 26; i++) {
      const x = 64 + rng.range(-22, 22);
      const y = 64 + rng.range(-22, 22);
      const r = rng.range(18, 40);
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(255,255,255,0.22)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 128, 128);
    }
    return tex(c, false);
  }) as THREE.CanvasTexture;
}

export function markingTexture() {
  return cached('marking', () => {
    const [c, ctx] = canvas(64, 64);
    ctx.fillStyle = '#e8e6df';
    ctx.fillRect(0, 0, 64, 64);
    const rng = new Rng(3);
    noise(ctx, 64, 64, rng, 0.15, 2);
    return tex(c);
  });
}

export function flagTexture() {
  return cached('flag', () => {
    const [c, ctx] = canvas(96, 64);
    ctx.fillStyle = '#1f3f94';
    ctx.fillRect(0, 0, 32, 64);
    ctx.fillStyle = '#f4f4f4';
    ctx.fillRect(32, 0, 32, 64);
    ctx.fillStyle = '#d42a2f';
    ctx.fillRect(64, 0, 32, 64);
    return tex(c, false);
  });
}

export function screenTexture(): THREE.CanvasTexture {
  return cached('screen', () => {
    const [c, ctx] = canvas(256, 144);
    const g = ctx.createLinearGradient(0, 0, 0, 144);
    g.addColorStop(0, '#2f8a3a');
    g.addColorStop(1, '#1f5e27');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 144);
    ctx.strokeStyle = 'rgba(255,255,255,0.7)';
    ctx.lineWidth = 2;
    ctx.strokeRect(20, 20, 216, 104);
    ctx.beginPath();
    ctx.moveTo(128, 20);
    ctx.lineTo(128, 124);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(128, 72, 18, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillRect(0, 0, 256, 18);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 12px Arial';
    ctx.fillText('VALMONT FC  1 - 1  RIVES', 60, 13);
    return tex(c, false);
  }) as THREE.CanvasTexture;
}
