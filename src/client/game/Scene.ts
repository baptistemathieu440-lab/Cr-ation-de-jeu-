import Phaser from 'phaser';
import {
  Grid, RANGE, SPEED, VISION, getMap, type MapDef, type Rect,
} from '../../shared/map';
import { COLORS, type GameEvent, type KillStyle, type View } from '../../shared/protocol';
import { avatarSvg, bodySvg, svgB64 } from '../avatar';
import { sfx } from '../audio';
import { net } from '../net';
import { gameEvents, input, useStore, viewListeners, type Near } from '../store';

const STYLES: KillStyle[] = ['poele', 'rouleau', 'friteuse', 'enclume'];
const FONT = 'Baloo 2, Fredoka, system-ui, sans-serif';
const TASK_ICON: Record<string, string> = { eplucher: '🥔', crepe: '🥞', tri: '📦', remuer: '🥄', coffre: '🔐', feux: '🔥' };

interface Other {
  spr: Phaser.GameObjects.Image;
  label: Phaser.GameObjects.Text;
  px: number;
  py: number;
  nx: number;
  ny: number;
  f: number;
  m: number;
  ghost: boolean;
  seen: number;
}

export class GameScene extends Phaser.Scene {
  private map: MapDef = getMap(useStore.getState().start?.mapId ?? 'chateau');
  private grid = new Grid(this.map);
  private lastFrame = 0;
  private me!: Phaser.GameObjects.Image;
  private meLabel!: Phaser.GameObjects.Text;
  private x = 0;
  private y = 0;
  private f = 1;
  private tp = -1;
  private others = new Map<string, Other>();
  private bodies = new Map<string, Phaser.GameObjects.Image>();
  private fog!: Phaser.GameObjects.RenderTexture;
  private light!: Phaser.GameObjects.Image;
  private fireTint!: Phaser.GameObjects.Rectangle;
  private dyn!: Phaser.GameObjects.Graphics;
  private view: View | null = null;
  private viewAt = 0;
  private gap = 100;
  private sentAt = 0;
  private sentX = 0;
  private sentY = 0;
  private keys = new Set<string>();
  private nearAt = 0;
  private lastNear = '';
  private stepT = 0;
  private visionR = VISION.crew;
  private cleanup: (() => void)[] = [];

  constructor() {
    super('game');
  }

  preload() {
    const st = useStore.getState().start!;
    for (const p of st.players) {
      const hex = COLORS[p.color].hex;
      for (let s = 0; s < 3; s++) this.load.svg(`p_${p.id}_${s}`, svgB64(avatarSvg(hex, p.hat, { step: s })), { width: 100, height: 100 });
      this.load.svg(`g_${p.id}`, svgB64(avatarSvg(hex, p.hat, { ghost: true })), { width: 100, height: 100 });
      for (const k of STYLES) this.load.svg(`b_${p.id}_${k}`, svgB64(bodySvg(hex, k)), { width: 100, height: 100 });
    }
  }

  create() {
    const st = useStore.getState();
    const myId = st.myId;
    this.makeLight();
    this.drawMap();
    this.dyn = this.add.graphics().setDepth(5);
    const mine = st.start!.players.find((p) => p.id === myId)!;
    void mine;
    this.me = this.add.image(0, 0, `p_${myId}_0`).setDisplaySize(54, 54).setDepth(20);
    this.meLabel = this.label(st.start!.players.find((p) => p.id === myId)!.name, myId);
    // calques « écran » : scrollFactor 0 + compensation du zoom (voir fitScreenLayers)
    this.fireTint = this.add.rectangle(0, 0, 10, 10, 0xff3b1f, 0).setScrollFactor(0).setDepth(80);
    this.fog = this.add.renderTexture(0, 0, this.scale.width, this.scale.height).setScrollFactor(0).setDepth(90);

    const cam = this.cameras.main;
    cam.setBackgroundColor('#160c26');
    cam.setBounds(-200, -200, this.map.w + 400, this.map.h + 400);
    this.applyZoom();
    this.scale.on('resize', this.onResize, this);

    const kd = (e: KeyboardEvent) => this.keyDown(e);
    const ku = (e: KeyboardEvent) => this.keys.delete(e.code);
    const blur = () => this.keys.clear();
    window.addEventListener('keydown', kd);
    window.addEventListener('keyup', ku);
    window.addEventListener('blur', blur);
    const onView = (v: View) => this.onView(v);
    const onEv = (e: GameEvent) => this.onEvent(e);
    viewListeners.add(onView);
    gameEvents.add(onEv);
    this.cleanup.push(
      () => window.removeEventListener('keydown', kd),
      () => window.removeEventListener('keyup', ku),
      () => window.removeEventListener('blur', blur),
      () => viewListeners.delete(onView),
      () => gameEvents.delete(onEv),
      () => this.scale.off('resize', this.onResize, this),
    );
    this.events.once(Phaser.Scenes.Events.DESTROY, () => this.cleanup.forEach((f) => f()));
    Object.assign(window, { __poele: this, __poeleInput: input }); // accès pour les tests automatisés
    const v = useStore.getState().view;
    if (v) this.onView(v);
  }

  private label(name: string, id: string) {
    const st = useStore.getState().start!;
    const p = st.players.find((x) => x.id === id)!;
    const mate = st.role === 'frite' && (st.mates.includes(id) || id === useStore.getState().myId);
    return this.add
      .text(0, 0, name, { fontFamily: FONT, fontSize: '15px', color: mate ? '#ff5a5f' : '#ffffff', stroke: '#1b0f2e', strokeThickness: 5, fontStyle: 'bold' })
      .setOrigin(0.5, 1)
      .setDepth(60)
      .setData('color', COLORS[p.color].hex);
  }

  private makeLight() {
    if (this.textures.exists('light')) return;
    const size = 512;
    const c = this.textures.createCanvas('light', size, size)!;
    const ctx = c.getContext();
    const g = ctx.createRadialGradient(size / 2, size / 2, size * 0.2, size / 2, size / 2, size / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.75, 'rgba(255,255,255,0.9)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    c.refresh();
    this.light = this.make.image({ key: 'light', add: false });
  }

  private applyZoom() {
    const w = this.scale.width, h = this.scale.height;
    this.cameras.main.setZoom(Phaser.Math.Clamp(Math.min(w, h * 1.4) / 900, 0.5, 1.3));
    this.fitScreenLayers();
  }
  /** les objets à scrollFactor 0 subissent quand même le zoom (autour du centre) : on le compense */
  private fitScreenLayers() {
    const w = this.scale.width, h = this.scale.height, z = this.cameras.main.zoom;
    if (this.fog.width !== w || this.fog.height !== h) this.fog.resize(w, h);
    this.fog.setOrigin(0.5).setPosition(w / 2, h / 2).setScale(1 / z);
    this.fireTint.setSize(w, h).setOrigin(0.5).setPosition(w / 2, h / 2).setScale(1 / z);
  }
  private onResize(size: Phaser.Structs.Size) {
    this.cameras.main.setSize(size.width, size.height);
    this.applyZoom();
  }

  // ─────────────────────────────────────────── décor
  private drawMap() {
    const M = this.map;
    const g = this.add.graphics().setDepth(0);
    const all: Rect[] = [...M.rooms, ...M.corridors];
    if (M.id === 'bateau') {
      // la mer tout autour du bateau
      g.fillStyle(0x48cae4, 1).fillRect(-300, -300, M.w + 600, M.h + 600);
      g.fillStyle(0x90e0ef, 0.6);
      for (let y = -260; y < M.h + 300; y += 70)
        for (let x = -280 + ((y / 70) % 2) * 60; x < M.w + 300; x += 120) g.fillRoundedRect(x, y, 46, 6, 3);
      // coque
      g.fillStyle(0xe63946, 1).fillRoundedRect(100, 15, 1960, 1075, { tl: 80, tr: 300, bl: 80, br: 300 });
      g.fillStyle(0xffffff, 1).fillRect(100, 1040, 1800, 14);
      g.fillStyle(0xa47148, 1).fillRoundedRect(122, 37, 1916, 1000, { tl: 60, tr: 280, bl: 60, br: 280 });
      g.fillStyle(0x8b5e34, 1);
      for (let y = 60; y < 1030; y += 34) g.fillRect(130, y, 1700, 3);
    }
    // murs : bande sombre autour de chaque zone praticable
    g.fillStyle(M.wall, 1);
    for (const r of all) g.fillRoundedRect(r.x - 16, r.y - 16, r.w + 32, r.h + 32, 14);
    g.fillStyle(M.wall2, 1);
    for (const r of all) g.fillRoundedRect(r.x - 10, r.y - 10, r.w + 20, r.h + 20, 10);
    // couloirs
    for (const c of M.corridors) {
      g.fillStyle(M.corridor, 1).fillRect(c.x, c.y, c.w, c.h);
      g.fillStyle(0x000000, 0.06);
      if (c.w > c.h) for (let x = c.x; x < c.x + c.w; x += 30) g.fillRect(x, c.y, 2, c.h);
      else for (let y = c.y; y < c.y + c.h; y += 30) g.fillRect(c.x, y, c.w, 2);
    }
    // pièces en damier
    for (const r of M.rooms) {
      for (let yy = r.y; yy < r.y + r.h; yy += 40)
        for (let xx = r.x; xx < r.x + r.w; xx += 40) {
          g.fillStyle(((xx - r.x) / 40 + (yy - r.y) / 40) % 2 ? r.floor2 : r.floor, 1);
          g.fillRect(xx, yy, Math.min(40, r.x + r.w - xx), Math.min(40, r.y + r.h - yy));
        }
      // plinthe haute (effet de mur)
      g.fillStyle(0x000000, 0.12).fillRect(r.x, r.y, r.w, 10);
    }
    if (M.id === 'chateau') {
      // tapis rouge du trône
      g.fillStyle(0xc9184a, 1).fillRect(990, 210, 40, 100);
      g.fillStyle(0xffd60a, 1).fillRect(990, 210, 4, 100).fillRect(1026, 210, 4, 100);
    } else {
      // hublots dans les murs des pièces
      for (const r of M.rooms)
        for (let x = r.x + 60; x < r.x + r.w - 40; x += 120) {
          g.fillStyle(0xcaf0f8, 1).fillCircle(x, r.y - 8, 7);
          g.lineStyle(2, 0xffd60a, 1).strokeCircle(x, r.y - 8, 7);
        }
    }

    for (const f of M.furniture) this.drawFurniture(g, f);

    // conduits / placards
    for (const v of M.vents) {
      g.fillStyle(0x2b2d42, 1).fillRoundedRect(v.x - 22, v.y - 16, 44, 32, 6);
      g.lineStyle(3, 0x8d99ae, 1).strokeRoundedRect(v.x - 22, v.y - 16, 44, 32, 6);
      g.fillStyle(0x8d99ae, 1);
      for (let i = -12; i <= 12; i += 8) g.fillRect(v.x + i - 1.5, v.y - 11, 3, 22);
    }
    // postes de tâches
    for (const s of M.stations) {
      g.fillStyle(0xffffff, 0.9).fillCircle(s.x, s.y, 17);
      g.lineStyle(3, M.wall, 1).strokeCircle(s.x, s.y, 17);
      this.add.text(s.x, s.y, TASK_ICON[s.type], { fontSize: '20px' }).setOrigin(0.5).setDepth(3);
    }
    // points de réparation
    for (const fp of M.fixPoints) {
      g.fillStyle(fp.kind === 'feu' ? 0xe63946 : 0xffd60a, 1).fillRoundedRect(fp.x - 14, fp.y - 18, 28, 36, 6);
      g.lineStyle(3, M.wall, 1).strokeRoundedRect(fp.x - 14, fp.y - 18, 28, 36, 6);
      this.add.text(fp.x, fp.y, fp.kind === 'feu' ? '🧯' : '⚡', { fontSize: '18px' }).setOrigin(0.5).setDepth(3);
    }
    // noms des pièces
    for (const r of M.rooms)
      this.add
        .text(r.x + r.w / 2, r.y + r.h - 18, r.name.toUpperCase(), { fontFamily: FONT, fontSize: '18px', color: '#' + M.wall.toString(16).padStart(6, '0'), fontStyle: 'bold' })
        .setOrigin(0.5)
        .setAlpha(0.45)
        .setDepth(1);
  }

  private drawFurniture(g: Phaser.GameObjects.Graphics, f: Rect & { kind: string }) {
    const shadow = () => g.fillStyle(0x000000, 0.18).fillRoundedRect(f.x + 4, f.y + 6, f.w, f.h, 8);
    shadow();
    switch (f.kind) {
      case 'table':
        g.fillStyle(0x9c6644, 1).fillRoundedRect(f.x, f.y, f.w, f.h, 10);
        g.fillStyle(0xb07d56, 1).fillRoundedRect(f.x + 6, f.y + 6, f.w - 12, f.h - 12, 8);
        // nappe + cloche
        g.fillStyle(0xffffff, 0.85).fillRect(f.x + 20, f.y + 10, f.w - 40, f.h - 20);
        const BELL = this.map.bell;
        g.fillStyle(0xffc300, 1).fillCircle(BELL.x, BELL.y - 2, 22);
        g.fillStyle(0xffd60a, 1).fillCircle(BELL.x - 5, BELL.y - 7, 12);
        g.lineStyle(3, 0x7a5200, 1).strokeCircle(BELL.x, BELL.y - 2, 22);
        g.fillStyle(0x7a5200, 1).fillCircle(BELL.x, BELL.y - 24, 5);
        break;
      case 'etagere':
        g.fillStyle(0x7f5539, 1).fillRect(f.x, f.y, f.w, f.h);
        for (let x = f.x + 8; x < f.x + f.w - 14; x += 26) {
          g.fillStyle([0xe63946, 0x2a9d8f, 0xe9c46a, 0xf4a261][(x / 26) % 4 | 0], 1).fillRoundedRect(x, f.y + 5, 16, f.h - 10, 3);
        }
        break;
      case 'caisse':
      case 'tonneau':
        if (f.kind === 'caisse') {
          g.fillStyle(0xc68b59, 1).fillRect(f.x, f.y, f.w, f.h);
          g.lineStyle(4, 0x7f5539, 1).strokeRect(f.x, f.y, f.w, f.h).lineBetween(f.x, f.y, f.x + f.w, f.y + f.h).lineBetween(f.x + f.w, f.y, f.x, f.y + f.h);
        } else {
          g.fillStyle(0x8b5e34, 1).fillCircle(f.x + f.w / 2, f.y + f.h / 2, f.w / 2);
          g.lineStyle(4, 0x3d2b1f, 1).strokeCircle(f.x + f.w / 2, f.y + f.h / 2, f.w / 2).strokeCircle(f.x + f.w / 2, f.y + f.h / 2, f.w / 3);
        }
        break;
      case 'four':
        g.fillStyle(0x6c757d, 1).fillRoundedRect(f.x, f.y, f.w, f.h, 6);
        for (let x = f.x + 12; x < f.x + f.w - 40; x += 85) {
          g.fillStyle(0x343a40, 1).fillRoundedRect(x, f.y + 6, 70, f.h - 12, 6);
          g.fillStyle(0xff7b00, 0.9).fillRoundedRect(x + 8, f.y + 12, 54, f.h - 24, 4);
        }
        break;
      case 'fromage':
        for (let i = 0; i < 3; i++) {
          g.fillStyle(0xffd166, 1).fillCircle(f.x + 22 + i * 43, f.y + 30, 24);
          g.lineStyle(3, 0xc9a227, 1).strokeCircle(f.x + 22 + i * 43, f.y + 30, 24);
          g.fillStyle(0xe9b949, 1).fillCircle(f.x + 16 + i * 43, f.y + 24, 5).fillCircle(f.x + 28 + i * 43, f.y + 36, 4);
        }
        break;
      case 'evier':
        g.fillStyle(0xadb5bd, 1).fillRoundedRect(f.x, f.y, f.w, f.h, 6);
        for (let x = f.x + 14; x < f.x + f.w - 50; x += 110) g.fillStyle(0x74c0fc, 1).fillRoundedRect(x, f.y + 6, 80, f.h - 12, 8);
        break;
      case 'banquet':
        g.fillStyle(0xffffff, 1).fillRoundedRect(f.x, f.y, f.w, f.h, 10);
        g.lineStyle(3, 0xc9184a, 1).strokeRoundedRect(f.x, f.y, f.w, f.h, 10);
        for (let x = f.x + 25; x < f.x + f.w; x += 45) g.fillStyle(0xdee2e6, 1).fillCircle(x, f.y + f.h / 2, 12);
        // trône du Roi Brocoli
        if (this.map.id === 'chateau') {
          g.fillStyle(0xffc300, 1).fillRoundedRect(985, 72, 50, 52, 10);
          g.fillStyle(0x2d6a4f, 1).fillCircle(1010, 88, 16).fillCircle(998, 80, 10).fillCircle(1022, 80, 10);
        }
        break;
      case 'moteur': {
        const cx = f.x + f.w / 2, cy = f.y + f.h / 2;
        g.fillStyle(0x495057, 1).fillRoundedRect(f.x, f.y, f.w, f.h, 14);
        g.fillStyle(0x6c757d, 1).fillCircle(cx, cy, f.w / 2 - 12);
        g.lineStyle(6, 0xadb5bd, 1).strokeCircle(cx, cy, f.w / 2 - 12);
        g.fillStyle(0xffd60a, 1);
        for (let a = 0; a < 6; a++) g.fillCircle(cx + Math.cos((a * Math.PI) / 3) * 28, cy + Math.sin((a * Math.PI) / 3) * 28, 7);
        g.fillStyle(0x343a40, 1).fillCircle(cx, cy, 12);
        g.fillStyle(0xadb5bd, 1).fillRect(f.x + f.w - 18, f.y - 22, 14, 26); // cheminée
        break;
      }
      case 'barre': {
        // la barre (gouvernail) du capitaine
        const cx = f.x + f.w / 2, cy = f.y + f.h / 2;
        g.lineStyle(6, 0x7f5539, 1).strokeCircle(cx, cy, f.w / 2 - 6);
        for (let a = 0; a < 8; a++) {
          const c = Math.cos((a * Math.PI) / 4), s = Math.sin((a * Math.PI) / 4);
          g.lineStyle(5, 0x9c6644, 1).lineBetween(cx, cy, cx + c * (f.w / 2 + 4), cy + s * (f.w / 2 + 4));
        }
        g.fillStyle(0xffc300, 1).fillCircle(cx, cy, 8);
        break;
      }
      case 'panneau':
        g.fillStyle(0x495057, 1).fillRect(f.x, f.y, f.w, f.h);
        for (let x = f.x + 10; x < f.x + f.w - 10; x += 24) g.fillStyle(x % 48 ? 0x38b000 : 0xffd60a, 1).fillCircle(x, f.y + f.h / 2, 5);
        break;
      default:
        g.fillStyle(0xced4da, 1).fillRoundedRect(f.x, f.y, f.w, f.h, 6);
        g.fillStyle(0x6c757d, 1).fillCircle(f.x + 25, f.y + f.h / 2, 8).fillCircle(f.x + 60, f.y + f.h / 2, 8);
    }
  }

  // ─────────────────────────────────────────── réseau
  private onView(v: View) {
    const now = performance.now();
    if (this.view) this.gap = Phaser.Math.Linear(this.gap, Phaser.Math.Clamp(now - this.viewAt, 40, 300), 0.25);
    this.view = v;
    this.viewAt = now;
    const myId = useStore.getState().myId;
    if (v.me.tp !== this.tp) {
      this.tp = v.me.tp;
      this.x = v.me.x;
      this.y = v.me.y;
      this.sentX = this.x;
      this.sentY = this.y;
    }
    // autres joueurs
    const stamp = v.t;
    for (const p of v.players) {
      if (p.id === myId) continue;
      let o = this.others.get(p.id);
      if (!o) {
        const name = useStore.getState().start!.players.find((x) => x.id === p.id)?.name ?? '?';
        o = { spr: this.add.image(p.x, p.y, `p_${p.id}_0`).setDisplaySize(54, 54).setDepth(19), label: this.label(name, p.id), px: p.x, py: p.y, nx: p.x, ny: p.y, f: p.f, m: 0, ghost: false, seen: stamp };
        this.others.set(p.id, o);
      }
      o.px = o.spr.x;
      o.py = o.spr.y;
      if (Math.hypot(p.x - o.px, p.y - o.py) > 200) {
        o.px = p.x;
        o.py = p.y;
      }
      o.nx = p.x;
      o.ny = p.y;
      o.f = p.f;
      o.m = p.m;
      o.ghost = !!p.g;
      o.seen = stamp;
      o.spr.setVisible(true);
      o.label.setVisible(true);
    }
    for (const [id, o] of this.others)
      if (o.seen !== stamp) {
        o.spr.destroy();
        o.label.destroy();
        this.others.delete(id);
      }
    // corps
    const bid = new Set(v.bodies.map((b) => b.id));
    for (const b of v.bodies)
      if (!this.bodies.has(b.id)) this.bodies.set(b.id, this.add.image(b.x, b.y, `b_${b.id}_${b.style}`).setDisplaySize(64, 64).setDepth(10));
    for (const [id, img] of this.bodies)
      if (!bid.has(id)) {
        img.destroy();
        this.bodies.delete(id);
      }
    const st = useStore.getState().start!;
    this.visionR = !v.me.alive ? 99999 : st.role === 'frite' ? VISION.impostor : v.lights ? VISION.dark : VISION.crew;
  }

  private onEvent(e: GameEvent) {
    if (e.k === 'kill' || e.k === 'blocked') {
      const txt = e.k === 'kill' ? 'SPLAT !' : 'BONK !';
      const t = this.add
        .text(e.x, e.y - 40, txt, { fontFamily: FONT, fontSize: '34px', color: e.k === 'kill' ? '#ff3b3b' : '#ffd60a', stroke: '#1b0f2e', strokeThickness: 7, fontStyle: 'bold' })
        .setOrigin(0.5)
        .setDepth(70)
        .setScale(0.3);
      this.tweens.add({ targets: t, scale: 1.2, duration: 180, ease: 'Back.easeOut', yoyo: false });
      this.tweens.add({ targets: t, y: e.y - 90, alpha: 0, delay: 700, duration: 600, onComplete: () => t.destroy() });
      for (let i = 0; i < 10; i++) {
        const c = this.add.circle(e.x, e.y, Phaser.Math.Between(3, 7), e.k === 'kill' ? 0xe63946 : 0xffd60a).setDepth(69);
        const a = Math.random() * Math.PI * 2, d = Phaser.Math.Between(25, 60);
        this.tweens.add({ targets: c, x: e.x + Math.cos(a) * d, y: e.y + Math.sin(a) * d, alpha: 0, duration: 600, onComplete: () => c.destroy() });
      }
      if (Math.hypot(e.x - this.x, e.y - this.y) < 400) this.cameras.main.shake(250, 0.012);
    }
  }

  // ─────────────────────────────────────────── entrées
  private typing() {
    const el = document.activeElement as HTMLElement | null;
    return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA');
  }
  private keyDown(e: KeyboardEvent) {
    if (this.typing() || useStore.getState().task !== null) return;
    this.keys.add(e.code);
    const near = useStore.getState().near;
    if (e.code === 'KeyE' || e.code === 'Space') {
      e.preventDefault();
      doUse(near);
    } else if (e.code === 'KeyR' && near.report) net.act({ t: 'report', body: near.report });
    else if (e.code === 'KeyF' && near.kill) killAction(near.kill);
    else if (e.code === 'KeyC') powerAction(near);
    else if (e.code === 'KeyX' && useStore.getState().start?.role === 'frite') useStore.setState({ sabMenu: !useStore.getState().sabMenu });
    else if (e.code === 'Tab' || e.code === 'KeyM') {
      e.preventDefault();
      useStore.setState({ showMap: !useStore.getState().showMap });
    }
  }

  // ─────────────────────────────────────────── boucle
  update(time: number, delta: number) {
    const v = this.view;
    const st = useStore.getState();
    // temps réel écoulé (le delta de Phaser est lissé et sous-estime le temps sur les appareils lents)
    const now = performance.now();
    const realDelta = this.lastFrame ? now - this.lastFrame : delta;
    this.lastFrame = now;
    if (!v || !st.start) return;
    delta = Math.min(100, realDelta);
    const dt = delta / 1000;
    const myId = st.myId;
    const ghost = !v.me.alive;

    // déplacement local (prédiction)
    let mx = input.jx, my = input.jy;
    if (!this.typing()) {
      if (this.keys.has('KeyA') || this.keys.has('KeyQ') || this.keys.has('ArrowLeft')) mx -= 1;
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) mx += 1;
      if (this.keys.has('KeyW') || this.keys.has('KeyZ') || this.keys.has('ArrowUp')) my -= 1;
      if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) my += 1;
    }
    const len = Math.hypot(mx, my);
    const canMove = v.phase === 'play' && st.task === null && v.me.stun <= 0 && !st.reveal;
    let moving = false;
    if (canMove && len > 0.1) {
      const k = Math.min(1, len);
      mx /= len;
      my /= len;
      const speed = SPEED * (st.start.power === 'turbo' && v.me.powerOn > 0 ? 1.7 : 1) * (ghost ? 1.2 : 1);
      const dx = mx * speed * k * dt, dy = my * speed * k * dt;
      if (ghost) {
        this.x = Phaser.Math.Clamp(this.x + dx, 0, this.map.w);
        this.y = Phaser.Math.Clamp(this.y + dy, 0, this.map.h);
      } else {
        const r = this.grid.move(this.x, this.y, dx, dy);
        this.x = r.x;
        this.y = r.y;
      }
      if (Math.abs(mx) > 0.2) this.f = mx < 0 ? -1 : 1;
      moving = true;
    }
    if (time - this.sentAt > 66 && (Math.abs(this.x - this.sentX) > 0.5 || Math.abs(this.y - this.sentY) > 0.5)) {
      this.sentAt = time;
      this.sentX = this.x;
      this.sentY = this.y;
      net.move(this.x, this.y, this.f);
    }
    // mon personnage
    this.stepT += moving ? delta : 0;
    const step = moving ? 1 + (Math.floor(this.stepT / 140) % 2) : 0;
    this.me.setTexture(ghost ? `g_${myId}` : `p_${myId}_${step}`).setDisplaySize(54, 54);
    this.me.setFlipX(this.f < 0).setPosition(this.x, this.y - 10 - (moving ? Math.abs(Math.sin(this.stepT / 90)) * 3 : 0) + (ghost ? Math.sin(time / 400) * 4 : 0));
    this.me.setAngle(v.me.stun > 0 ? Math.sin(time / 60) * 12 : 0);
    this.meLabel.setPosition(this.x, this.y - 40);
    this.cameras.main.centerOn(this.x, this.y);

    // autres joueurs (interpolation)
    const k = Phaser.Math.Clamp((performance.now() - this.viewAt) / this.gap, 0, 1);
    for (const [id, o] of this.others) {
      const x = o.px + (o.nx - o.px) * k, y = o.py + (o.ny - o.py) * k;
      const step2 = o.m ? 1 + (Math.floor(time / 140) % 2) : 0;
      o.spr.setTexture(o.ghost ? `g_${id}` : `p_${id}_${step2}`).setDisplaySize(54, 54).setFlipX(o.f < 0);
      o.spr.setPosition(x, y - 10 - (o.m ? Math.abs(Math.sin(time / 90)) * 3 : 0) + (o.ghost ? Math.sin(time / 400) * 4 : 0)).setDepth(19 + y / 10000);
      o.label.setPosition(x, y - 40);
    }
    this.me.setDepth(20 + this.y / 10000);

    // repères dynamiques : mes tâches, réparations
    const g = this.dyn;
    g.clear();
    const pulse = 0.5 + Math.sin(time / 220) * 0.5;
    if (st.start.role === 'patate' || st.start.role === 'frite')
      for (const sid of st.start.tasks) {
        if (v.me.done.includes(sid)) continue;
        const s = this.map.stations[sid];
        g.lineStyle(4, 0xffd60a, 0.5 + pulse * 0.5).strokeCircle(s.x, s.y, 24 + pulse * 5);
      }
    if (v.lights || v.fire > 0)
      for (const fp of this.map.fixPoints) {
        if ((fp.kind === 'lumiere' && !v.lights) || (fp.kind === 'feu' && (v.fire <= 0 || v.fixed.includes(fp.id)))) continue;
        g.lineStyle(5, 0xff3b3b, 0.5 + pulse * 0.5).strokeCircle(fp.x, fp.y, 28 + pulse * 8);
      }
    this.fireTint.setFillStyle(0xff3b1f, v.fire > 0 ? 0.08 + pulse * 0.12 : 0);

    // brouillard (vision)
    this.fog.clear();
    if (this.visionR < 5000 && v.phase === 'play') {
      const cam = this.cameras.main;
      this.fog.fill(0x0d0618, 0.93);
      const r = this.visionR * cam.zoom;
      const sx = (this.x - cam.worldView.x) * cam.zoom, sy = (this.y - cam.worldView.y) * cam.zoom;
      this.light.setScale((r * 2.25) / 512);
      this.fog.erase(this.light, sx, sy);
    }

    // ce qui est à portée (pour les boutons)
    if (time - this.nearAt > 100) {
      this.nearAt = time;
      const near = this.computeNear(v);
      const key = JSON.stringify(near);
      if (key !== this.lastNear) {
        this.lastNear = key;
        useStore.setState({ near });
      }
    }
  }

  private computeNear(v: View): Near {
    const st = useStore.getState();
    const s = st.start!;
    const me = { x: this.x, y: this.y };
    const d = (p: { x: number; y: number }) => Math.hypot(p.x - me.x, p.y - me.y);
    const near: Near = { use: null, report: null, kill: null, sniff: null };
    if (v.phase !== 'play') return near;
    const alive = v.me.alive;
    // utiliser : réparation > tâche > cloche > conduit
    if (alive && (v.lights || v.fire > 0)) {
      const fp = this.map.fixPoints.find((x) => d(x) <= RANGE.fix && ((x.kind === 'lumiere' && v.lights) || (x.kind === 'feu' && v.fire > 0 && !v.fixed.includes(x.id))));
      if (fp) near.use = { kind: 'fix', id: fp.id, label: fp.kind === 'feu' ? 'Éteindre' : 'Réparer' };
    }
    if (!near.use) {
      const t = s.tasks.map((id) => this.map.stations[id]).find((x) => !v.me.done.includes(x.id) && d(x) <= RANGE.use);
      if (t) near.use = { kind: 'task', id: t.id, label: t.name };
    }
    if (!near.use && alive && d(this.map.bell) <= RANGE.bell) near.use = { kind: 'bell', id: 0, label: 'Cloche d’urgence' };
    if (!near.use && alive && s.role === 'frite') {
      const vent = this.map.vents.find((x) => d(x) <= RANGE.vent);
      if (vent) near.use = { kind: 'vent', id: vent.id, label: 'Placard secret' };
    }
    if (alive) {
      const b = v.bodies.find((x) => d(x) <= RANGE.report);
      if (b) near.report = b.id;
    }
    const others = v.players.filter((p) => p.id !== st.myId && !p.g && v.alive.includes(p.id));
    let best: string | null = null, bd = Infinity;
    for (const p of others) {
      const dd = d(p);
      if (dd < bd) {
        bd = dd;
        best = p.id;
      }
    }
    if (alive && s.role === 'frite' && best) {
      const cand = others.filter((p) => !s.mates.includes(p.id)).sort((a, b) => d(a) - d(b))[0];
      if (cand && d(cand) <= RANGE.kill) near.kill = cand.id;
    }
    if (alive && s.power === 'flair' && best && bd <= RANGE.power) near.sniff = best;
    return near;
  }

  /** pour les tests automatisés : itinéraire (parcours en largeur sur une grille de 20 px) */
  debugPath(tx: number, ty: number) {
    const C = 20, cols = Math.ceil(this.map.w / C), rows = Math.ceil(this.map.h / C);
    const idx = (x: number, y: number) => y * cols + x;
    const sx = Math.floor(this.x / C), sy = Math.floor(this.y / C), gx = Math.floor(tx / C), gy = Math.floor(ty / C);
    const prev = new Int32Array(cols * rows).fill(-1);
    const q = [idx(sx, sy)];
    prev[q[0]] = q[0];
    while (q.length) {
      const c = q.shift()!;
      if (c === idx(gx, gy)) break;
      const cx = c % cols, cy = (c / cols) | 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = cx + dx, ny = cy + dy;
        if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
        const n = idx(nx, ny);
        if (prev[n] !== -1 || !this.grid.fits(nx * C + C / 2, ny * C + C / 2)) continue;
        prev[n] = c;
        q.push(n);
      }
    }
    const out: [number, number][] = [];
    let c = idx(gx, gy);
    if (prev[c] === -1) return [[tx, ty]];
    while (c !== prev[c]) {
      out.unshift([(c % cols) * C + C / 2, ((c / cols) | 0) * C + C / 2]);
      c = prev[c];
    }
    return out;
  }

  /** pour les tests automatisés */
  debugState() {
    return { x: this.x, y: this.y, tp: this.tp, others: [...this.others.keys()] };
  }
}

// ─────────────────────────────────────────── actions partagées (boutons + clavier)
export function doUse(near: Near) {
  const u = near.use;
  if (!u) return;
  if (u.kind === 'task') {
    useStore.setState({ task: u.id as number });
    sfx('click');
  } else if (u.kind === 'bell') net.act({ t: 'bell' });
  else if (u.kind === 'vent') {
    net.act({ t: 'vent' });
    sfx('vent');
  } else if (u.kind === 'fix') net.act({ t: 'fix', point: u.id as string });
}
export function killAction(target: string) {
  net.act({ t: 'kill', target });
}
export function powerAction(near: Near) {
  const s = useStore.getState().start;
  if (!s?.power) return;
  if (s.power === 'flair') {
    if (!near.sniff) return useStore.getState().toast('👃 Approchez-vous de quelqu’un pour le renifler.');
    net.act({ t: 'power', target: near.sniff });
  } else net.act({ t: 'power' });
  sfx('click');
}
