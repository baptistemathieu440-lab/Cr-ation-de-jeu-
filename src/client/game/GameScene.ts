import Phaser from 'phaser';
import { MAP_H, MAP_W, buildMap, shade, type CityMap } from '../../shared/map';
import { missionById, type MissionDef } from '../../shared/missions';
import type { Fx, Snapshot } from '../../shared/protocol';
import * as act from '../actions';
import { sfx } from '../audio';
import { session } from '../session';
import { useStore } from '../store';
import { civTexture, makeTextures } from './textures';

interface Ent {
  spr: Phaser.GameObjects.Image;
  px: number;
  py: number;
  nx: number;
  ny: number;
  seen: number;
}
interface CivEnt extends Ent {
  alert: Phaser.GameObjects.Image;
  sign?: Phaser.GameObjects.Image;
}
interface CopEnt extends Ent {
  ring: Phaser.GameObjects.Image;
  squad: number;
  angle: number;
}
interface VehEnt extends Ent {
  lr: Phaser.GameObjects.Image;
  lb: Phaser.GameObjects.Image;
  pa: number;
  na: number;
  flags: number;
}

const colorNum = (c: string) => parseInt(c.replace('#', ''), 16);

/**
 * Scène Phaser : dessine la ville, interpole les instantanés et transforme la souris/le clavier en ordres.
 * Aucune logique de jeu ici : tout vient du serveur (ou de la simulation solo).
 */
export class GameScene extends Phaser.Scene {
  private map!: CityMap;
  private mission!: MissionDef;
  private civs = new Map<number, CivEnt>();
  private cops = new Map<number, CopEnt>();
  private vehs = new Map<number, VehEnt>();
  private labels = new Map<number, Phaser.GameObjects.Text>();
  private snap: Snapshot | null = null;
  private snapAt = 0;
  private snapGap = 100;
  private shopLayer!: Phaser.GameObjects.Graphics;
  private overlay!: Phaser.GameObjects.Graphics;
  private boxG!: Phaser.GameObjects.Graphics;
  private rain!: Phaser.GameObjects.TileSprite;
  private hint!: Phaser.GameObjects.Text;
  private unsub: (() => void) | null = null;
  private unsubStore: (() => void) | null = null;
  private keys = new Set<string>();
  private drag: { button: number; sx: number; sy: number; wx: number; wy: number; cx: number; cy: number; moved: boolean } | null = null;
  private colors = new Map<string, number>();
  private lastShops = '';
  private onKeyDown = (e: KeyboardEvent) => this.keyDown(e);
  private onKeyUp = (e: KeyboardEvent) => this.keys.delete(e.key.toLowerCase());

  constructor() {
    super('game');
  }

  create() {
    const st = useStore.getState();
    this.mission = missionById(st.start?.missionId ?? 'retraites');
    for (const p of st.start?.players ?? []) this.colors.set(p.id, colorNum(p.color));
    this.map = buildMap();
    makeTextures(this);
    this.drawCity();
    this.shopLayer = this.add.graphics().setDepth(2);
    this.overlay = this.add.graphics().setDepth(4);
    this.boxG = this.add.graphics().setDepth(50);
    this.rain = this.add.tileSprite(0, 0, this.scale.width, this.scale.height, 'rain').setOrigin(0).setScrollFactor(0).setDepth(60).setVisible(false);
    this.hint = this.add
      .text(0, 0, '', { fontFamily: 'Fredoka, system-ui, sans-serif', fontSize: '15px', color: '#fff', backgroundColor: '#000000aa', padding: { x: 8, y: 4 } })
      .setScrollFactor(0)
      .setDepth(70)
      .setVisible(false);

    const cam = this.cameras.main;
    cam.setBackgroundColor('#7fb069');
    cam.setBounds(-300, -300, MAP_W + 600, MAP_H + 600);
    this.fitCamera();
    this.scale.on('resize', this.onResize, this);

    this.input.mouse?.disableContextMenu();
    this.input.on('pointerdown', this.pDown, this);
    this.input.on('pointermove', this.pMove, this);
    this.input.on('pointerup', this.pUp, this);
    this.input.on('wheel', (_p: Phaser.Input.Pointer, _o: unknown, _dx: number, dy: number) => this.zoomAt(dy > 0 ? 0.88 : 1.14, this.input.activePointer));
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);

    (window as unknown as { __crisis?: unknown }).__crisis = this; // accès pour les tests automatisés
    this.unsub = session.onSnap((s) => this.onSnap(s));
    if (useStore.getState().hud) this.onSnap(useStore.getState().hud!);
    this.unsubStore = useStore.subscribe((s, prev) => {
      if (s.arrestMode !== prev.arrestMode) this.input.setDefaultCursor(s.arrestMode ? 'crosshair' : 'default');
    });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.cleanup());
    this.events.once(Phaser.Scenes.Events.DESTROY, () => this.cleanup());
  }

  private cleanup() {
    this.unsub?.();
    this.unsubStore?.();
    this.unsub = this.unsubStore = null;
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    this.scale.off('resize', this.onResize, this);
  }

  /** coordonnées écran (CSS px dans le canvas) d'un point du monde : utilisé par les tests */
  worldToScreen(x: number, y: number) {
    const c = this.cameras.main;
    return { x: (x - c.worldView.x) * c.zoom, y: (y - c.worldView.y) * c.zoom };
  }
  flaggedCivs() {
    return [...this.civs.entries()].filter(([, e]) => ((e.spr.getData('flags') as number) & 20) === 4).map(([id, e]) => ({ id, x: e.spr.x, y: e.spr.y }));
  }
  squadCenter(id: number) {
    const q = this.snap?.squads.find((s) => s.id === id);
    return q ? { x: q.cx, y: q.cy } : null;
  }

  private onResize(size: Phaser.Structs.Size) {
    this.rain.setSize(size.width, size.height);
    this.cameras.main.setSize(size.width, size.height);
  }

  private fitCamera() {
    const cam = this.cameras.main;
    const z = Math.min(this.scale.width / MAP_W, this.scale.height / MAP_H) * 1.02;
    cam.setZoom(Phaser.Math.Clamp(z, 0.35, 2.5));
    cam.centerOn(MAP_W / 2, MAP_H / 2);
  }

  private zoomAt(k: number, p: Phaser.Input.Pointer) {
    const cam = this.cameras.main;
    const before = cam.getWorldPoint(p.x, p.y);
    cam.setZoom(Phaser.Math.Clamp(cam.zoom * k, 0.35, 2.5));
    const after = cam.getWorldPoint(p.x, p.y);
    cam.scrollX += before.x - after.x;
    cam.scrollY += before.y - after.y;
  }

  // ────────────────────────────────────────── Décor
  private drawCity() {
    const g = this.add.graphics().setDepth(0);
    // herbe / sol
    g.fillStyle(0x86c06c, 1).fillRect(0, 0, MAP_W, MAP_H);
    // trottoirs : un liseré clair autour des routes
    g.fillStyle(0xd9d4c7, 1);
    for (const r of this.map.roads) g.fillRect(r.x - 12, r.y - 12, r.w + 24, r.h + 24);
    // places pavées
    const place = this.map.zones.find((z) => z.id === 'place')!;
    g.fillStyle(0xe8dcc0, 1).fillRect(place.x, place.y, place.w, place.h);
    g.lineStyle(1, 0xd6c8a6, 0.8);
    for (let x = place.x; x < place.x + place.w; x += 40) g.lineBetween(x, place.y, x, place.y + place.h);
    for (let y = place.y; y < place.y + place.h; y += 40) g.lineBetween(place.x, y, place.x + place.w, y);
    const parc = this.map.zones.find((z) => z.id === 'parc')!;
    g.fillStyle(0x6fb35a, 1).fillRect(parc.x, parc.y, parc.w, parc.h);
    g.fillStyle(0xd8c49a, 1).fillRoundedRect(150, 600, 30, 300, 8);
    g.fillRect(0, 740, 330, 24);
    const stade = this.map.zones.find((z) => z.id === 'stade')!;
    g.fillStyle(0xcfcabd, 1).fillRect(stade.x, stade.y, stade.w, stade.h);
    // routes
    for (const r of this.map.roads) {
      g.fillStyle(r.main ? 0x4a4e5a : 0x5a5e6a, 1).fillRect(r.x, r.y, r.w, r.h);
    }
    // marquages
    g.fillStyle(0xf5f5f5, 0.85);
    for (const r of this.map.roads) {
      if (r.horizontal) {
        const y = r.y + r.h / 2 - 1.5;
        for (let x = r.x + 10; x < r.x + r.w; x += 46) g.fillRect(x, y, 24, 3);
      } else {
        const x = r.x + r.w / 2 - 1.5;
        for (let y = r.y + 10; y < r.y + r.h; y += 46) g.fillRect(x, y, 3, 24);
      }
    }
    // passages piétons aux carrefours du boulevard
    g.fillStyle(0xffffff, 0.9);
    for (const cx of [330, 1210]) for (let i = 0; i < 6; i++) g.fillRect(cx - 18 + i * 0, 524 + i * 12, 14, 7);
    // fontaine
    g.fillStyle(0x9ab0c0, 1).fillCircle(800, 440, 26);
    g.fillStyle(0x5ec8f2, 1).fillCircle(800, 440, 19);
    g.fillStyle(0xbfefff, 1).fillCircle(800, 440, 6);

    // bâtiments (ombre + toit)
    for (const b of this.map.buildings) {
      g.fillStyle(0x000000, 0.18).fillRect(b.x + 6, b.y + 7, b.w, b.h);
      if (b.kind === 'stade') {
        g.fillStyle(0x8d99ae, 1).fillRoundedRect(b.x, b.y, b.w, b.h, 40);
        g.fillStyle(0x5c677d, 1).fillRoundedRect(b.x + 14, b.y + 14, b.w - 28, b.h - 28, 30);
        g.fillStyle(0x3fa34d, 1).fillRect(b.x + 40, b.y + 40, b.w - 80, b.h - 80);
        g.lineStyle(2, 0xffffff, 0.9).strokeRect(b.x + 48, b.y + 48, b.w - 96, b.h - 96);
        g.lineBetween(b.x + b.w / 2, b.y + 48, b.x + b.w / 2, b.y + b.h - 48);
        g.strokeCircle(b.x + b.w / 2, b.y + b.h / 2, 22);
        continue;
      }
      if (b.kind === 'mairie') {
        g.fillStyle(0xf1e4c3, 1).fillRect(b.x, b.y, b.w, b.h);
        g.fillStyle(0x4a6fa5, 1).fillRect(b.x + 8, b.y + 8, b.w - 16, b.h - 16);
        g.fillStyle(0x6b8fc5, 1).fillRect(b.x + 8, b.y + 8, b.w - 16, (b.h - 16) / 2);
        g.fillStyle(0xf1e4c3, 1).fillCircle(b.x + b.w / 2, b.y + b.h / 2, 22);
        g.fillStyle(0x4a6fa5, 1).fillCircle(b.x + b.w / 2, b.y + b.h / 2, 16);
        g.lineStyle(2, 0x2b3a55, 1).strokeRect(b.x, b.y, b.w, b.h);
        continue;
      }
      g.fillStyle(b.color, 1).fillRect(b.x, b.y, b.w, b.h);
      g.fillStyle(b.roof, 1).fillRect(b.x + 5, b.y + 5, b.w - 10, b.h - 10);
      g.fillStyle(shade(b.color, 1.12), 1).fillRect(b.x + 5, b.y + 5, b.w - 10, 6);
      // petits éléments de toit
      if (b.w > 50 && b.h > 50) {
        g.fillStyle(0x7a7f8a, 1).fillRect(b.x + b.w - 24, b.y + 14, 12, 10);
      }
      g.lineStyle(1.5, shade(b.color, 0.55), 1).strokeRect(b.x, b.y, b.w, b.h);
    }
    // arbres et bancs
    for (const t of this.map.trees) this.add.image(t.x, t.y, 'tree').setDepth(5).setScale(0.85 + ((t.x * 7 + t.y) % 10) / 40);

    // noms
    const label = (x: number, y: number, s: string, size = 14) =>
      this.add
        .text(x, y, s, { fontFamily: 'Fredoka, system-ui, sans-serif', fontSize: `${size}px`, color: '#ffffff', stroke: '#1b1b2f', strokeThickness: 4 })
        .setOrigin(0.5)
        .setDepth(6)
        .setAlpha(0.9);
    label(800, 256, '🏛️ MAIRIE', 16);
    label(1435, 750, '🏟️ STADE', 16);
    label(800, 490, 'Place de la Mairie', 12);
    label(165, 625, '🌳 Parc', 12);
    label(140, 548, 'Boulevard de la République', 11);

    // éléments propres à la mission
    const m = this.mission;
    const mg = this.add.graphics().setDepth(1);
    if (m.route) {
      mg.lineStyle(10, 0xffd23f, 0.35);
      for (let i = 0; i < m.route.length - 1; i++) mg.lineBetween(m.route[i].x, m.route[i].y, m.route[i + 1].x, m.route[i + 1].y);
      const end = m.route[m.route.length - 1];
      this.add.image(end.x + 18, end.y - 16, 'flag').setDepth(6);
    }
    if (m.id === 'mairie') {
      const pv = this.map.zones.find((z) => z.id === 'parvis')!;
      mg.fillStyle(0xe63946, 0.22).fillRect(pv.x, pv.y, pv.w, pv.h);
      mg.lineStyle(3, 0xe63946, 0.8).strokeRect(pv.x, pv.y, pv.w, pv.h);
      label(pv.x + pv.w / 2, pv.y + pv.h / 2, 'PARVIS – zone à protéger', 12);
    }
    for (const gr of m.groups) {
      if (!gr.gate) continue;
      const c = gr.team === 0 ? 0xd62828 : 0x7b2cbf;
      mg.fillStyle(c, 0.35).fillCircle(gr.gate.x, gr.gate.y, 26);
      mg.lineStyle(3, c, 0.9).strokeCircle(gr.gate.x, gr.gate.y, 26);
      label(gr.gate.x, gr.gate.y - 36, gr.team === 0 ? 'Porte Valmont' : 'Porte Port-Royal', 11);
    }
  }

  private drawShops(shops: number[]) {
    const key = shops.join(',');
    if (key === this.lastShops) return;
    this.lastShops = key;
    const g = this.shopLayer;
    g.clear();
    for (const s of this.map.shops) {
      const b = this.map.buildings[s.building];
      const hp = shops[s.id] ?? 100;
      // auvent rayé
      const col = hp > 60 ? 0xe63946 : hp > 25 ? 0xf4a261 : 0x6c757d;
      for (let x = b.x; x < b.x + b.w - 2; x += 10) {
        g.fillStyle((x - b.x) % 20 === 0 ? col : 0xffffff, 1).fillRect(x, b.y - 2, Math.min(10, b.x + b.w - x), 9);
      }
      // vitrine
      g.fillStyle(hp > 25 ? 0xaee2ff : 0x333333, 1).fillRect(b.x + 6, b.y + 9, b.w - 12, 5);
      if (hp < 100) {
        g.fillStyle(0x000000, 0.55).fillRect(b.x + 4, b.y + b.h - 8, b.w - 8, 5);
        g.fillStyle(hp > 60 ? 0x3ddc97 : hp > 25 ? 0xffb020 : 0xe5383b, 1).fillRect(b.x + 4, b.y + b.h - 8, ((b.w - 8) * hp) / 100, 5);
      }
      if (hp <= 25) {
        g.lineStyle(1.5, 0x111111, 0.9);
        g.lineBetween(b.x + 10, b.y + 8, b.x + 20, b.y + 16);
        g.lineBetween(b.x + 20, b.y + 16, b.x + 14, b.y + 26);
      }
    }
  }

  // ────────────────────────────────────────── Instantanés
  private onSnap(s: Snapshot) {
    const now = performance.now();
    if (this.snap && s.tick !== this.snap.tick) this.snapGap = Phaser.Math.Linear(this.snapGap, Phaser.Math.Clamp(now - this.snapAt, 30, 300), 0.3);
    const fresh = !this.snap || s.tick !== this.snap.tick;
    this.snap = s;
    this.snapAt = now;
    if (!fresh) return;
    const stamp = s.tick;

    // civils
    for (let i = 0; i < s.civ.length; i += 5) {
      const [id, x, y, kind, flags] = [s.civ[i], s.civ[i + 1], s.civ[i + 2], s.civ[i + 3], s.civ[i + 4]];
      let e = this.civs.get(id);
      if (!e) {
        const spr = this.add.image(x, y, civTexture(kind, flags)).setDepth(10);
        const alert = this.add.image(x, y - 16, 'alert').setDepth(30).setVisible(false);
        e = { spr, alert, px: x, py: y, nx: x, ny: y, seen: stamp };
        if (kind <= 2 && id % 4 === 0) e.sign = this.add.image(x, y - 10, 'sign').setDepth(11);
        spr.setData('civ', id);
        this.civs.set(id, e);
      }
      e.px = e.spr.x;
      e.py = e.spr.y;
      e.nx = x;
      e.ny = y;
      e.seen = stamp;
      e.spr.setTexture(civTexture(kind, flags));
      e.spr.setTint(flags & 8 ? 0x9fd3ff : 0xffffff);
      e.spr.setAlpha(flags & 16 ? 0.55 : 1);
      e.spr.setData('flags', flags);
      e.spr.setData('kind', kind);
      e.alert.setVisible(!!(flags & 4) && !(flags & 16));
      e.sign?.setVisible(!(flags & 16) && !(flags & 32));
    }
    for (const [id, e] of this.civs)
      if (e.seen !== stamp) {
        e.spr.destroy();
        e.alert.destroy();
        e.sign?.destroy();
        this.civs.delete(id);
      }

    // policiers
    const owners = new Map(s.squads.map((q) => [q.id, q.owner]));
    for (let i = 0; i < s.off.length; i += 5) {
      const [id, x, y, squad, flags] = [s.off[i], s.off[i + 1], s.off[i + 2], s.off[i + 3], s.off[i + 4]];
      let e = this.cops.get(id);
      if (!e) {
        const ring = this.add.image(x, y, 'ring').setDepth(8).setScale(0.62);
        const spr = this.add.image(x, y, 'cop').setDepth(12);
        e = { spr, ring, px: x, py: y, nx: x, ny: y, seen: stamp, squad, angle: -Math.PI / 2 };
        this.cops.set(id, e);
      }
      e.px = e.spr.x;
      e.py = e.spr.y;
      e.nx = x;
      e.ny = y;
      e.seen = stamp;
      e.squad = squad;
      e.ring.setTint(this.colors.get(owners.get(squad) ?? '') ?? 0xffffff);
      e.spr.setTint(flags & 1 ? 0xaaaaaa : 0xffffff);
    }
    for (const [id, e] of this.cops)
      if (e.seen !== stamp) {
        e.spr.destroy();
        e.ring.destroy();
        this.cops.delete(id);
      }

    // véhicules
    const vkind = new Map(s.vehicles.map((v) => [v.id, v.kind]));
    for (let i = 0; i < s.veh.length; i += 5) {
      const [id, x, y, a100, flags] = [s.veh[i], s.veh[i + 1], s.veh[i + 2], s.veh[i + 3], s.veh[i + 4]];
      const a = a100 / 100;
      let e = this.vehs.get(id);
      if (!e) {
        const spr = this.add.image(x, y, vkind.get(id) === 'canon' ? 'canon' : 'van').setDepth(14).setRotation(a);
        const lr = this.add.image(x, y, 'lightR').setDepth(15).setBlendMode(Phaser.BlendModes.ADD);
        const lb = this.add.image(x, y, 'lightB').setDepth(15).setBlendMode(Phaser.BlendModes.ADD);
        e = { spr, lr, lb, px: x, py: y, nx: x, ny: y, pa: a, na: a, seen: stamp, flags };
        this.vehs.set(id, e);
      }
      e.px = e.spr.x;
      e.py = e.spr.y;
      e.pa = e.spr.rotation;
      e.nx = x;
      e.ny = y;
      e.na = a;
      e.flags = flags;
      e.seen = stamp;
    }
    for (const [id, e] of this.vehs)
      if (e.seen !== stamp) {
        e.spr.destroy();
        e.lr.destroy();
        e.lb.destroy();
        this.vehs.delete(id);
      }

    // étiquettes d'escouade
    const showNames = useStore.getState().settings.showNames;
    for (const q of s.squads) {
      let t = this.labels.get(q.id);
      if (!t) {
        t = this.add
          .text(0, 0, '', { fontFamily: 'Fredoka, system-ui, sans-serif', fontSize: '12px', color: '#ffffff', stroke: '#0b1a3a', strokeThickness: 4, fontStyle: 'bold' })
          .setOrigin(0.5, 1)
          .setDepth(40);
        this.labels.set(q.id, t);
      }
      const name = s.scores && showNames ? (useStore.getState().start?.players.find((p) => p.id === q.owner)?.name ?? '') : '';
      t.setText(q.size ? `${q.name}${name ? ` · ${name}` : ''}` : '');
      t.setColor(Phaser.Display.Color.IntegerToColor(this.colors.get(q.owner) ?? 0xffffff).rgba);
    }

    this.drawShops(s.shops);
    this.rain.setVisible(s.rain);
    for (const f of s.fx) this.playFx(f);
  }

  private playFx(f: Fx) {
    if (f.k === 'proj') {
      const r = this.add.image(f.x1, f.y1, 'rock').setDepth(35);
      this.tweens.add({
        targets: r,
        x: f.x2,
        y: f.y2,
        duration: 380,
        onComplete: () => {
          r.destroy();
          if (f.hit) this.spark(f.x2, f.y2, 0xffd23f);
        },
      });
    } else if (f.k === 'pop') {
      const t = this.add
        .text(f.x, f.y, f.text, { fontFamily: 'Fredoka, system-ui, sans-serif', fontSize: '15px', color: f.color ?? '#ffffff', stroke: '#000000', strokeThickness: 4, fontStyle: 'bold' })
        .setOrigin(0.5)
        .setDepth(45);
      this.tweens.add({ targets: t, y: f.y - 34, alpha: 0, duration: 1400, ease: 'Cubic.easeOut', onComplete: () => t.destroy() });
    } else if (f.k === 'spark') this.spark(f.x, f.y, 0xff6b6b);
  }

  private spark(x: number, y: number, c: number) {
    for (let i = 0; i < 6; i++) {
      const d = this.add.image(x, y, 'dot').setDepth(36).setTint(c).setScale(0.6);
      const a = (i / 6) * Math.PI * 2;
      this.tweens.add({ targets: d, x: x + Math.cos(a) * 16, y: y + Math.sin(a) * 16, alpha: 0, scale: 0.1, duration: 380, onComplete: () => d.destroy() });
    }
  }

  // ────────────────────────────────────────── Boucle d'affichage
  update(time: number, delta: number) {
    const k = Phaser.Math.Clamp((performance.now() - this.snapAt) / this.snapGap, 0, 1);
    const lerp = (a: number, b: number) => a + (b - a) * k;
    for (const e of this.civs.values()) {
      const x = lerp(e.px, e.nx), y = lerp(e.py, e.ny);
      const fl = (e.spr.getData('flags') as number) ?? 0;
      const wob = fl & 64 ? Math.sin(time / 50 + e.nx) * 1.5 : 0;
      e.spr.setPosition(x + wob, y);
      const dx = e.nx - e.px, dy = e.ny - e.py;
      if (dx * dx + dy * dy > 0.5) e.spr.setRotation(Math.atan2(dy, dx));
      e.alert.setPosition(x, y - 16 + Math.sin(time / 150) * 2);
      e.sign?.setPosition(x + 2, y - 10);
    }
    const s = useStore.getState();
    const sel = new Set(s.selSquads);
    for (const e of this.cops.values()) {
      const x = lerp(e.px, e.nx), y = lerp(e.py, e.ny);
      const dx = e.nx - e.px, dy = e.ny - e.py;
      if (dx * dx + dy * dy > 0.8) e.angle = Math.atan2(dy, dx);
      else {
        const q = this.snap?.squads.find((qq) => qq.id === e.squad);
        if (q && q.mode === 'ligne') e.angle = Phaser.Math.Angle.RotateTo(e.angle, this.faceAngle(q), 0.1);
      }
      e.spr.setPosition(x, y).setRotation(e.angle);
      const selected = sel.has(e.squad);
      e.ring.setPosition(x, y).setScale(selected ? 0.75 : 0.55).setAlpha(selected ? 1 : 0.7);
    }
    for (const e of this.vehs.values()) {
      const x = lerp(e.px, e.nx), y = lerp(e.py, e.ny);
      const a = e.pa + Phaser.Math.Angle.Wrap(e.na - e.pa) * k;
      e.spr.setPosition(x, y).setRotation(a);
      const on = e.flags & 1;
      const blink = Math.floor(time / 180) % 2 === 0;
      const ox = Math.cos(a) * 6, oy = Math.sin(a) * 6;
      const px = -Math.sin(a) * 6, py = Math.cos(a) * 6;
      e.lr.setPosition(x + ox + px, y + oy + py).setVisible(!!on && blink).setScale(on ? 1.4 : 1);
      e.lb.setPosition(x + ox - px, y + oy - py).setVisible(!!on && !blink).setScale(on ? 1.4 : 1);
      e.spr.setTint(s.selVehicles.includes(this.vehIdOf(e)) ? 0xfff3b0 : 0xffffff);
    }
    // étiquettes
    if (this.snap) {
      for (const q of this.snap.squads) {
        const t = this.labels.get(q.id);
        if (!t) continue;
        let cx = 0, cy = 0, n = 0;
        for (const e of this.cops.values())
          if (e.squad === q.id) {
            cx += e.spr.x;
            cy += e.spr.y;
            n++;
          }
        if (n) t.setPosition(cx / n, cy / n - 18).setVisible(true);
        else t.setVisible(false);
        t.setScale(1 / Math.max(0.7, this.cameras.main.zoom));
      }
    }
    this.drawOverlay(time);
    this.scrollKeys(delta);
    if (this.rain.visible) {
      this.rain.tilePositionX -= delta * 0.08;
      this.rain.tilePositionY -= delta * 0.5;
    }
  }

  private vehIdOf(e: VehEnt) {
    for (const [id, v] of this.vehs) if (v === e) return id;
    return -1;
  }

  /** une ligne fait face à la direction d'où elle est venue (vers sa cible), sinon vers le sud */
  private faceAngle(q: { cx: number; cy: number; tx: number; ty: number }) {
    // face au cortège / à la foule la plus proche : approximation simple = vers le centre de la carte
    const fx = 800 - q.cx, fy = 520 - q.cy;
    return Math.atan2(fy, fx);
  }

  private drawOverlay(time: number) {
    const g = this.overlay;
    g.clear();
    if (!this.snap) return;
    const s = useStore.getState();
    const sel = new Set(s.selSquads);
    for (const q of this.snap.squads) {
      if (!sel.has(q.id) || !q.size) continue;
      const col = this.colors.get(q.owner) ?? 0xffffff;
      // cible de déplacement
      if (Math.hypot(q.tx - q.cx, q.ty - q.cy) > 20) {
        g.lineStyle(2, col, 0.6).lineBetween(q.cx, q.cy, q.tx, q.ty);
        g.lineStyle(2, col, 0.9).strokeCircle(q.tx, q.ty, 8 + Math.sin(time / 150) * 2);
      }
      // rayon de dialogue
      if (q.action === 'dialogue') {
        g.fillStyle(0x3ddc97, 0.08).fillCircle(q.cx, q.cy, 115);
        g.lineStyle(1.5, 0x3ddc97, 0.5).strokeCircle(q.cx, q.cy, 115);
      }
    }
    // jets d'eau
    for (const e of this.vehs.values()) {
      if (!(e.flags & 2)) continue;
      const a = e.spr.rotation;
      const x = e.spr.x + Math.cos(a) * 20, y = e.spr.y + Math.sin(a) * 20;
      g.fillStyle(0x7fd3ff, 0.35);
      g.slice(x, y, 150, a - 0.35, a + 0.35, false).fillPath();
      g.fillStyle(0xffffff, 0.35);
      for (let i = 0; i < 6; i++) {
        const r = ((time / 3 + i * 25) % 150) + 10;
        const aa = a + Math.sin(time / 90 + i) * 0.25;
        g.fillCircle(x + Math.cos(aa) * r, y + Math.sin(aa) * r, 3);
      }
    }
    // mode interpellation : surligne les cibles possibles
    if (s.arrestMode) {
      for (const e of this.civs.values()) {
        const fl = (e.spr.getData('flags') as number) ?? 0;
        if (fl & 4 && !(fl & 16)) g.lineStyle(2, 0xffd23f, 0.9).strokeCircle(e.spr.x, e.spr.y, 12);
      }
    }
  }

  // ────────────────────────────────────────── Entrées
  private typing() {
    const el = document.activeElement as HTMLElement | null;
    return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable);
  }

  private keyDown(e: KeyboardEvent) {
    if (this.typing()) return;
    const k = e.key.toLowerCase();
    this.keys.add(k);
    if (k === 'escape') {
      useStore.getState().select([], []);
    } else if (k === 'a' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      act.selectAll();
    } else if (k === 'tab') {
      e.preventDefault();
      act.selectAll();
    } else if (/^[1-9]$/.test(k)) act.selectIndex(Number(k) - 1);
    else if (k === 'l') act.setMode('ligne');
    else if (k === 'g') act.setMode('groupe');
    else if (k === 'f') act.setAction('dialogue');
    else if (k === 'r') act.setAction('repousser');
    else if (k === 'e') act.toggleArrest();
    else if (k === 'x') act.setAction('aucune');
    else if (k === 'h') act.siren();
    else if (k === 'c') act.spray();
    else if (k === ' ') {
      e.preventDefault();
      this.fitCamera();
    }
  }

  private scrollKeys(delta: number) {
    if (this.typing() || !this.keys.size) return;
    const cam = this.cameras.main;
    const sp = (0.7 * delta) / cam.zoom;
    if (this.keys.has('arrowleft') || this.keys.has('q')) cam.scrollX -= sp;
    if (this.keys.has('arrowright') || this.keys.has('d')) cam.scrollX += sp;
    if (this.keys.has('arrowup') || this.keys.has('z') || this.keys.has('w')) cam.scrollY -= sp;
    if (this.keys.has('arrowdown') || this.keys.has('s')) cam.scrollY += sp;
  }

  private pDown(p: Phaser.Input.Pointer) {
    const cam = this.cameras.main;
    this.drag = { button: p.button, sx: p.x, sy: p.y, wx: p.worldX, wy: p.worldY, cx: cam.scrollX, cy: cam.scrollY, moved: false };
  }

  private pMove(p: Phaser.Input.Pointer) {
    const d = this.drag;
    if (!d) {
      this.updateHint(p);
      return;
    }
    if (Math.hypot(p.x - d.sx, p.y - d.sy) > 7) d.moved = true;
    if (!d.moved) return;
    const cam = this.cameras.main;
    // tactile à un doigt sans sélection = déplacer la caméra ; souris droite/milieu = déplacer la caméra
    if (d.button === 2 || d.button === 1 || (p.wasTouch && !useStore.getState().selSquads.length && !useStore.getState().selVehicles.length)) {
      cam.scrollX = d.cx - (p.x - d.sx) / cam.zoom;
      cam.scrollY = d.cy - (p.y - d.sy) / cam.zoom;
      return;
    }
    if (d.button === 0) {
      const g = this.boxG;
      g.clear();
      const x = Math.min(d.wx, p.worldX), y = Math.min(d.wy, p.worldY);
      g.fillStyle(0xffffff, 0.12).fillRect(x, y, Math.abs(p.worldX - d.wx), Math.abs(p.worldY - d.wy));
      g.lineStyle(1.5 / cam.zoom, 0xffffff, 0.9).strokeRect(x, y, Math.abs(p.worldX - d.wx), Math.abs(p.worldY - d.wy));
    }
  }

  private pUp(p: Phaser.Input.Pointer) {
    const d = this.drag;
    this.drag = null;
    this.boxG.clear();
    if (!d || this.snap?.phase === undefined) return;
    const st = useStore.getState();
    const shift = p.event instanceof MouseEvent ? p.event.shiftKey : false;
    if (d.moved) {
      if (d.button === 0 && !(p.wasTouch && !st.selSquads.length && !st.selVehicles.length)) this.boxSelect(d.wx, d.wy, p.worldX, p.worldY, shift);
      return;
    }
    const wx = p.worldX, wy = p.worldY;
    if (d.button === 0) {
      const own = this.unitAt(wx, wy);
      if (own) {
        if (own.squad !== undefined) st.select([own.squad], [], shift);
        else st.select([], [own.vehicle!], shift);
        sfx('select');
        return;
      }
    }
    if (d.button !== 0 && d.button !== 2) return;
    const civ = this.civAt(wx, wy);
    if (civ !== null && st.selSquads.length) {
      const fl = this.civs.get(civ)!.spr.getData('flags') as number;
      if (st.arrestMode || fl & 4) {
        this.arrest(civ);
        return;
      }
    }
    if (st.arrestMode) {
      useStore.setState({ arrestMode: false });
      return;
    }
    if (st.selSquads.length || st.selVehicles.length) {
      session.send({ t: 'move', squads: st.selSquads, vehicles: st.selVehicles, x: Math.round(wx), y: Math.round(wy) });
      this.moveMarker(wx, wy);
      sfx('order');
    } else if (d.button === 0) {
      // clic dans le vide sans sélection : petite aide
      st.toast('Cliquez sur un de vos policiers (anneau de votre couleur) pour le sélectionner.', 'info');
    }
  }

  private moveMarker(x: number, y: number) {
    const c = this.add.image(x, y, 'ring').setDepth(41).setTint(0xffffff).setScale(1.4);
    this.tweens.add({ targets: c, scale: 0.3, alpha: 0, duration: 450, onComplete: () => c.destroy() });
  }

  private arrest(civ: number) {
    const st = useStore.getState();
    const c = this.civs.get(civ);
    if (!c || !this.snap) return;
    // escouade sélectionnée la plus proche
    let best = -1, bd = Infinity;
    for (const q of this.snap.squads) {
      if (!st.selSquads.includes(q.id) || !q.size) continue;
      const dd = Math.hypot(q.cx - c.spr.x, q.cy - c.spr.y);
      if (dd < bd) {
        bd = dd;
        best = q.id;
      }
    }
    if (best < 0) return;
    session.send({ t: 'arrest', squad: best, civ });
    useStore.setState({ arrestMode: false });
    sfx('order');
  }

  private unitAt(x: number, y: number): { squad?: number; vehicle?: number } | null {
    const me = useStore.getState().myId;
    if (!this.snap) return null;
    const mine = new Set(this.snap.squads.filter((q) => q.owner === me).map((q) => q.id));
    let best: { squad?: number; vehicle?: number } | null = null, bd = 16;
    for (const e of this.cops.values()) {
      if (!mine.has(e.squad)) continue;
      const d = Math.hypot(e.spr.x - x, e.spr.y - y);
      if (d < bd) {
        bd = d;
        best = { squad: e.squad };
      }
    }
    if (best) return best;
    const myVeh = new Set(this.snap.vehicles.filter((v) => v.owner === me).map((v) => v.id));
    for (const [id, e] of this.vehs) {
      if (!myVeh.has(id)) continue;
      if (Math.hypot(e.spr.x - x, e.spr.y - y) < 28) return { vehicle: id };
    }
    return null;
  }

  private civAt(x: number, y: number): number | null {
    let best: number | null = null, bd = 13;
    for (const [id, e] of this.civs) {
      const fl = (e.spr.getData('flags') as number) ?? 0;
      if (fl & 16) continue;
      const d = Math.hypot(e.spr.x - x, e.spr.y - y);
      if (d < bd) {
        bd = d;
        best = id;
      }
    }
    return best;
  }

  private boxSelect(x1: number, y1: number, x2: number, y2: number, add: boolean) {
    const me = useStore.getState().myId;
    if (!this.snap) return;
    const minX = Math.min(x1, x2), maxX = Math.max(x1, x2), minY = Math.min(y1, y2), maxY = Math.max(y1, y2);
    const inside = (x: number, y: number) => x >= minX && x <= maxX && y >= minY && y <= maxY;
    const mine = new Set(this.snap.squads.filter((q) => q.owner === me).map((q) => q.id));
    const squads = new Set<number>();
    for (const e of this.cops.values()) if (mine.has(e.squad) && inside(e.spr.x, e.spr.y)) squads.add(e.squad);
    const vehicles: number[] = [];
    for (const v of this.snap.vehicles) {
      const e = this.vehs.get(v.id);
      if (v.owner === me && e && inside(e.spr.x, e.spr.y)) vehicles.push(v.id);
    }
    if (add) {
      const st = useStore.getState();
      st.set({ selSquads: [...new Set([...st.selSquads, ...squads])], selVehicles: [...new Set([...st.selVehicles, ...vehicles])] });
    } else useStore.getState().select([...squads], vehicles);
    if (squads.size || vehicles.length) sfx('select');
  }

  private updateHint(p: Phaser.Input.Pointer) {
    const civ = this.civAt(p.worldX, p.worldY);
    if (civ === null) {
      this.hint.setVisible(false);
      this.input.setDefaultCursor(useStore.getState().arrestMode ? 'crosshair' : this.unitAt(p.worldX, p.worldY) ? 'pointer' : 'default');
      return;
    }
    const e = this.civs.get(civ)!;
    const fl = (e.spr.getData('flags') as number) ?? 0;
    const kind = (e.spr.getData('kind') as number) ?? 0;
    const names = ['Manifestant', 'Manifestant agité', 'Manifestant', 'Supporter Valmont', 'Supporter Port-Royal', 'Militant banane', 'Chien errant', 'Livreur de pizza', 'Mamie'];
    const mood = ['calme 🙂', 'énervé 😠', 'furieux 😡', 'hors de lui 🤬'][fl & 3];
    const txt = `${names[kind]} — ${mood}${fl & 4 ? '\n⚠️ Fauteur de troubles : cliquez pour interpeller' : ''}`;
    this.hint.setText(txt).setPosition(p.x + 16, p.y + 14).setVisible(true);
    this.input.setDefaultCursor(fl & 4 || useStore.getState().arrestMode ? 'crosshair' : 'default');
  }
}
