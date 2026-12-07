import { describe, expect, it } from 'vitest';
import { DT, Game, TIMES } from '../server/game';
import { Grid, MAPS, getMap, spawnPoint } from '../src/shared/map';
import type { Settings } from '../src/shared/protocol';

const mk = (n: number, seed = 7, settings: Settings = { map: 'chateau', impostors: 1, killCooldown: 25, tasks: 4 }) =>
  new Game(Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `J${i}`, color: i, hat: 'toque' as const })), settings, seed);
const run = (g: Game, s: number) => {
  for (let i = 0; i < s / DT; i++) g.step();
};
/** téléporte (pour les tests) en respectant le contrôle de vitesse */
const put = (g: Game, id: string, x: number, y: number) => {
  const p = g.get(id)!;
  p.x = x;
  p.y = y;
};

for (const MAP of MAPS)
  describe(`carte ${MAP.name}`, () => {
    const grid = new Grid(MAP);
    it('points de départ, postes, conduits, réparations et cloche sont accessibles', () => {
      for (let n = 1; n <= 10; n++) for (let i = 0; i < n; i++) expect(grid.fits(spawnPoint(MAP, i, n).x, spawnPoint(MAP, i, n).y), `spawn ${i}/${n}`).toBe(true);
      for (const s of MAP.stations) expect(grid.fits(s.x, s.y), s.name).toBe(true);
      for (const v of MAP.vents) expect(grid.fits(v.x, v.y), `conduit ${v.id}`).toBe(true);
      for (const f of MAP.fixPoints) expect(grid.fits(f.x, f.y), f.name).toBe(true);
      expect(MAP.stations.map((s) => s.id)).toEqual(MAP.stations.map((_, i) => i));
    });
    it('tout est atteignable à pied depuis le départ (pas de pièce isolée)', () => {
      const start = spawnPoint(MAP, 0, 1);
      const seen = new Uint8Array(grid.cols * grid.rows);
      const q = [[Math.floor(start.x / 10), Math.floor(start.y / 10)]];
      seen[q[0][1] * grid.cols + q[0][0]] = 1;
      while (q.length) {
        const [cx, cy] = q.pop()!;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = cx + dx, ny = cy + dy;
          if (nx < 0 || ny < 0 || nx >= grid.cols || ny >= grid.rows || seen[ny * grid.cols + nx]) continue;
          if (!grid.fits(nx * 10 + 5, ny * 10 + 5)) continue;
          seen[ny * grid.cols + nx] = 1;
          q.push([nx, ny]);
        }
      }
      const reach = (p: { x: number; y: number }) => seen[Math.floor(p.y / 10) * grid.cols + Math.floor(p.x / 10)];
      for (const s of MAP.stations) expect(reach(s), s.name).toBe(1);
      for (const v of MAP.vents) expect(reach(v), `conduit ${v.id}`).toBe(1);
      for (const f of MAP.fixPoints) expect(reach(f), f.name).toBe(1);
      // la cloche est utilisable depuis au moins une case praticable
      let bellOk = false;
      for (let a = 0; a < 16; a++) {
        const x = MAP.bell.x + Math.cos((a / 16) * Math.PI * 2) * 110, y = MAP.bell.y + Math.sin((a / 16) * Math.PI * 2) * 110;
        if (grid.fits(x, y) && reach({ x, y })) bellOk = true;
      }
      expect(bellOk).toBe(true);
      // chaque pièce a au moins un endroit atteignable
      for (const r of MAP.rooms) expect(reach({ x: r.x + r.w / 2, y: r.y + r.h - 30 }) || reach({ x: r.x + r.w / 2, y: r.y + 40 }), r.name).toBe(1);
    });
  });

describe('murs', () => {
  it('les murs bloquent', () => {
    const grid = new Grid(getMap('chateau'));
    const r = grid.move(1010, 500, 0, -400);
    expect(grid.fits(r.x, r.y)).toBe(true);
    const w = grid.move(820, 470, -300, 0);
    expect(w.x).toBeGreaterThan(800);
  });
});

const M = getMap('chateau');
const { stations: STATIONS, vents: VENTS, fixPoints: FIX_POINTS, bell: BELL } = M;

describe('règles', () => {
  it('distribue les rôles', () => {
    const g = mk(6);
    expect(g.players.filter((p) => p.role === 'frite')).toHaveLength(1);
    const g2 = mk(8, 3, { map: 'chateau', impostors: 2, killCooldown: 25, tasks: 4 });
    expect(g2.players.filter((p) => p.role === 'frite')).toHaveLength(2);
    const t = mk(1);
    expect(t.training).toBe(true);
    expect(t.players[0].role).toBe('patate');
  });

  it('élimination, corps, signalement, vote et éjection', () => {
    const g = mk(5);
    const f = g.players.find((p) => p.role === 'frite')!;
    const [v, w] = g.players.filter((p) => p.role === 'patate' && p.power !== 'bouclier');
    expect(v).toBeTruthy();
    g.act(f.id, { t: 'kill', target: v.id });
    expect(v.alive).toBe(true); // recharge initiale
    run(g, TIMES.firstKill + 0.1);
    put(g, f.id, v.x + 30, v.y);
    g.act(f.id, { t: 'kill', target: v.id });
    expect(v.alive).toBe(false);
    expect(g.bodies).toHaveLength(1);
    const ev = g.drainEvents(v.id);
    expect(ev.some((e) => e.k === 'kill')).toBe(true);
    // le fantôme voit tout, les vivants ne voient pas les fantômes
    expect(g.view(w.id).players.some((p) => p.id === v.id)).toBe(false);
    // signalement
    put(g, w.id, g.bodies[0].x + 50, g.bodies[0].y);
    g.act(w.id, { t: 'report', body: v.id });
    expect(g.phase).toBe('meeting');
    expect(g.meetingText()).toContain('retrouvé');
    g.act(w.id, { t: 'vote', target: f.id }); // trop tôt : discussion
    expect(g.meeting!.votes.size).toBe(0);
    run(g, TIMES.discussion + 0.1);
    for (const p of g.players) if (p.alive) g.act(p.id, { t: 'vote', target: p === f ? w.id : f.id });
    g.step();
    expect(g.phase).toBe('eject');
    expect(g.eject!.wasFrite).toBe(true);
    run(g, TIMES.eject + 0.1);
    expect(g.phase).toBe('ended');
    expect(g.result!.winner).toBe('patate');
  });

  it('les Frites gagnent quand elles sont aussi nombreuses', () => {
    const g = mk(3);
    const f = g.players.find((p) => p.role === 'frite')!;
    const v = g.players.find((p) => p.role === 'patate' && p.power !== 'bouclier') ?? g.players.find((p) => p.role === 'patate')!;
    v.shield = false;
    run(g, TIMES.firstKill + 0.1);
    put(g, f.id, v.x + 20, v.y);
    g.act(f.id, { t: 'kill', target: v.id });
    expect(g.phase).toBe('ended');
    expect(g.result!.winner).toBe('frite');
  });

  it('le couvercle blindé bloque une attaque', () => {
    const g = mk(5);
    const f = g.players.find((p) => p.role === 'frite')!;
    const v = g.players.find((p) => p.role === 'patate')!;
    v.power = 'bouclier';
    v.shield = true;
    run(g, TIMES.firstKill + 0.1);
    put(g, f.id, v.x + 20, v.y);
    g.act(f.id, { t: 'kill', target: v.id });
    expect(v.alive).toBe(true);
    expect(v.shield).toBe(false);
    expect(f.stun).toBeGreaterThan(0);
  });

  it('tâches : il faut être à côté du poste ; toutes faites = victoire des patates', () => {
    const g = mk(4);
    const crew = g.players.filter((p) => p.role === 'patate');
    const s0 = STATIONS[crew[0].tasks[0]];
    g.act(crew[0].id, { t: 'task', station: s0.id });
    expect(crew[0].done.size).toBe(0);
    for (const p of crew)
      for (const sid of p.tasks) {
        const s = STATIONS[sid];
        put(g, p.id, s.x, s.y);
        g.act(p.id, { t: 'task', station: sid });
      }
    expect(g.result?.winner).toBe('patate');
  });

  it('déplacements trop rapides ou dans un mur refusés', () => {
    const g = mk(3);
    const p = g.players[0];
    const tp = p.tp;
    g.step();
    g.move(p.id, p.x + 500, p.y, 1);
    expect(p.tp).toBe(tp + 1);
    g.move(p.id, p.x + 5, p.y, 1);
    expect(p.tp).toBe(tp + 1);
  });

  it('vision : une patate ne voit pas un joueur à l’autre bout de la carte', () => {
    const g = mk(4);
    const [a, b] = g.players;
    put(g, b.id, 300, 200);
    expect(g.view(a.id).players.some((p) => p.id === b.id)).toBe(false);
  });

  it('sabotage incendie non réparé = victoire des Frites ; réparé = sauvé', () => {
    const g = mk(5);
    const f = g.players.find((p) => p.role === 'frite')!;
    run(g, 11);
    g.act(f.id, { t: 'sabotage', kind: 'feu' });
    expect(g.fire).toBeGreaterThan(0);
    const c = g.players.find((p) => p.role === 'patate')!;
    for (const fp of FIX_POINTS.filter((x) => x.kind === 'feu')) {
      put(g, c.id, fp.x, fp.y);
      g.act(c.id, { t: 'fix', point: fp.id });
    }
    expect(g.fire).toBe(0);
    const g2 = mk(5);
    const f2 = g2.players.find((p) => p.role === 'frite')!;
    run(g2, 11);
    g2.act(f2.id, { t: 'sabotage', kind: 'feu' });
    run(g2, TIMES.fire + 1);
    expect(g2.result?.winner).toBe('frite');
  });

  it('cloche d’urgence et conduits', () => {
    const g = mk(4);
    const f = g.players.find((p) => p.role === 'frite')!;
    put(g, f.id, VENTS[0].x, VENTS[0].y);
    g.act(f.id, { t: 'vent' });
    expect([f.x, f.y]).toEqual([VENTS[1].x, VENTS[1].y]);
    const c = g.players.find((p) => p.role === 'patate')!;
    run(g, TIMES.bellCd + 1);
    put(g, c.id, BELL.x, BELL.y - 80);
    g.act(c.id, { t: 'bell' });
    expect(g.phase).toBe('meeting');
    expect(c.bells).toBe(0);
  });

  it('un joueur qui quitte est compté comme éliminé', () => {
    const g = mk(4);
    const f = g.players.find((p) => p.role === 'frite')!;
    g.removePlayer(f.id);
    expect(g.result?.winner).toBe('patate');
  });
});

describe('deuxième carte', () => {
  it('une partie sur le Bateau-Raclette utilise ses propres postes', () => {
    const g = mk(4, 5, { map: 'bateau', impostors: 1, killCooldown: 25, tasks: 4 });
    expect(g.startInfo('p0').mapId).toBe('bateau');
    const B = getMap('bateau');
    const crew = g.players.filter((p) => p.role === 'patate');
    for (const p of crew)
      for (const sid of p.tasks) {
        const s = B.stations[sid];
        put(g, p.id, s.x, s.y);
        g.act(p.id, { t: 'task', station: sid });
      }
    expect(g.result?.winner).toBe('patate');
  });
});
