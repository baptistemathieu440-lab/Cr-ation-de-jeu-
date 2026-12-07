import { describe, expect, it } from 'vitest';
import { MISSIONS } from '../src/shared/missions';
import { NavGrid } from '../src/shared/nav';
import { buildMap, MAP_H, MAP_W } from '../src/shared/map';
import { GameSim } from '../src/shared/sim';
import { autoplay } from './autoplay';

const P = [{ id: 'a', name: 'A', color: '#fff' }, { id: 'b', name: 'B', color: '#000' }];

function run(sim: GameSim, seconds: number, auto = false) {
  for (let i = 0; i < seconds * 20 && !sim.ended; i++) {
    if (auto && i % 20 === 0) for (const p of sim.players) autoplay(sim, p.id);
    sim.step();
    if (i % 2 === 0) sim.snapshot();
  }
}

describe('carte et navigation', () => {
  it('trouve un chemin entre deux rues en contournant les bâtiments', () => {
    const map = buildMap();
    const nav = new NavGrid(MAP_W, MAP_H, 10, [...map.buildings, ...map.obstacles], 5);
    const p = nav.findPath({ x: 20, y: 560 }, { x: 800, y: 330 });
    expect(p).not.toBeNull();
    expect(p![p!.length - 1].y).toBeLessThan(345);
  });
  it('aucun point d’apparition de foule n’est dans un bâtiment', () => {
    const map = buildMap();
    const nav = new NavGrid(MAP_W, MAP_H, 10, [...map.buildings, ...map.obstacles], 5);
    for (const m of MISSIONS) for (const g of m.groups) expect(nav.walkable(g.spawn.x, g.spawn.y), `${m.id}`).toBe(true);
  });
});

describe('simulation', () => {
  it('est déterministe à graine égale', () => {
    const a = new GameSim('reforme', P, 42);
    const b = new GameSim('reforme', P, 42);
    run(a, 30);
    run(b, 30);
    expect(a.snapshot().civ).toEqual(b.snapshot().civ);
  });

  it('répartit les escouades entre les joueurs (au moins une chacun, jusqu’à 8 joueurs)', () => {
    const eight = Array.from({ length: 8 }, (_, i) => ({ id: `p${i}`, name: `P${i}`, color: '#fff' }));
    const sim = new GameSim('retraites', eight, 1);
    for (const p of eight) expect(sim.squads.some((s) => s.owner === p.id)).toBe(true);
  });

  it('déplace une escouade et refuse les ordres sur les unités d’un autre joueur', () => {
    const sim = new GameSim('retraites', P, 3);
    const sq = sim.squads.find((s) => s.owner === 'b')!;
    sim.command('a', { t: 'move', squads: [sq.id], vehicles: [], x: 1000, y: 300 });
    expect(sq.path).toBeNull();
    sim.command('b', { t: 'move', squads: [sq.id], vehicles: [], x: 1000, y: 300 });
    run(sim, 15);
    expect(Math.hypot(sq.ax - sq.tx, sq.ay - sq.ty)).toBeLessThan(10);
  });

  it('interpeller un innocent est pénalisé, un fauteur de troubles rapporte des points', () => {
    const sim = new GameSim('retraites', P, 5);
    run(sim, 3);
    const sq = sim.squads.find((s) => s.owner === 'a')!;
    const innocent = sim.civs.find((c) => c.kind === 'pacifique')!;
    innocent.x = sq.ax + 40;
    innocent.y = sq.ay;
    sim.command('a', { t: 'arrest', squad: sq.id, civ: innocent.id });
    run(sim, 4);
    expect(sim.wrongArrests).toBe(1);
    const guilty = sim.civs.find((c) => c.kind === 'pacifique' && c.state === 'normal')!;
    guilty.offence = true;
    guilty.x = sq.ax - 40;
    guilty.y = sq.ay;
    guilty.speed = 1;
    sim.command('a', { t: 'arrest', squad: sq.id, civ: guilty.id });
    run(sim, 5);
    expect(sim.arrests).toBe(1);
    expect(sim.snapshot().scores.a).toBe(60 - 80 + Math.round(0));
  });

  it('le dialogue fait baisser la colère', () => {
    const sim = new GameSim('reforme', P, 9);
    run(sim, 20);
    const sq = sim.squads[0];
    const crowd = sim.civs.filter((c) => c.group === 0).slice(0, 10);
    for (const c of crowd) {
      c.x = sq.ax + 30;
      c.y = sq.ay + 30;
      c.anger = 0.8;
      c.speed = 0;
    }
    sim.command(sq.owner, { t: 'action', squads: [sq.id], action: 'dialogue' });
    run(sim, 5);
    const avg = crowd.reduce((s, c) => s + c.anger, 0) / crowd.length;
    expect(avg).toBeLessThan(0.75);
  });

  for (const m of MISSIONS) {
    it(`mission « ${m.title} » : se termine, et est gagnable par un joueur actif`, () => {
      const sim = new GameSim(m.id, P, 11);
      run(sim, m.duration + 5, true);
      expect(sim.ended).toBe(true);
      expect(sim.result!.success).toBe(true);
      expect(sim.result!.score).toBeGreaterThan(0);
    });
  }
});
