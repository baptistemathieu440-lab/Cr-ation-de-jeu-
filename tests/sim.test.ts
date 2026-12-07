import { describe, expect, it } from 'vitest';
import { Rng } from '../src/core/rng';
import { buildValmontMap } from '../src/sim/map';
import { NavGrid } from '../src/sim/navgrid';
import { formationOffsets } from '../src/sim/formations';
import { buildReport, applyReport } from '../src/missions/report';
import { MISSIONS } from '../src/missions/defs';
import { newProfile } from '../src/game/profile';
import { makeSim, run } from './helpers';

describe('noyau', () => {
  it('RNG déterministe', () => {
    const a = new Rng(5);
    const b = new Rng(5);
    for (let i = 0; i < 100; i++) expect(a.next()).toBe(b.next());
  });

  it('A* contourne les bâtiments et ne traverse aucun obstacle', () => {
    const map = buildValmontMap();
    const nav = new NavGrid(map, 0.6);
    const path = nav.findPath({ x: -100, z: -120 }, { x: 100, z: 120 });
    expect(path).not.toBeNull();
    let prev = { x: -100, z: -120 };
    for (const p of path!) {
      expect(nav.lineOfSight(prev, p)).toBe(true);
      prev = p;
    }
  });

  it('formations : un emplacement par agent', () => {
    for (const f of ['line', 'double', 'column', 'wedge', 'circle', 'spread'] as const) {
      expect(formationOffsets(f, 8)).toHaveLength(8);
    }
  });

  it('la carte contient des commerces et des zones', () => {
    const map = buildValmontMap();
    expect(map.shops.length).toBeGreaterThan(10);
    expect(map.zones.find((z) => z.id === 'prefcourt')).toBeTruthy();
  });
});

describe('simulation', () => {
  it('même graine + mêmes commandes = même partie', () => {
    const a = makeSim('m02', 99);
    const b = makeSim('m02', 99);
    a.dispatch({ t: 'move', unitIds: ['alpha'], x: 0, z: -30 });
    b.dispatch({ t: 'move', unitIds: ['alpha'], x: 0, z: -30 });
    run(a, 60);
    run(b, 60);
    expect(a.metrics.tension).toBe(b.metrics.tension);
    expect(a.civs.map((c) => c.x)).toEqual(b.civs.map((c) => c.x));
  });

  it('chaque mission démarre et avance sans erreur', () => {
    for (const m of MISSIONS) {
      const sim = makeSim(m.id, 3);
      run(sim, 30);
      expect(sim.civs.length).toBeGreaterThan(10);
      expect(sim.time).toBeGreaterThan(5);
    }
  });

  it('une unité rejoint sa destination en formation', () => {
    const sim = makeSim('m01', 1);
    sim.dispatch({ t: 'move', unitIds: ['alpha'], x: 60, z: 0 });
    run(sim, 70);
    const u = sim.unit('alpha')!;
    expect(Math.hypot(u.anchor.x - 60, u.anchor.z)).toBeLessThan(3);
    const members = u.memberIds.map((id) => sim.cop(id)!);
    const avg = members.reduce((s, o) => s + Math.hypot(o.x - 60, o.z), 0) / members.length;
    expect(avg).toBeLessThan(8);
  });

  it('le dialogue fait baisser la colère de la foule', () => {
    const avgAnger = (withMediation: boolean) => {
      const sim = makeSim('m07', 11);
      if (withMediation) {
        sim.dispatch({ t: 'move', unitIds: ['med', 'alpha'], x: 70, z: 70 });
        run(sim, 25);
        sim.dispatch({ t: 'mediate', unitIds: ['med', 'alpha'] });
      } else run(sim, 25);
      run(sim, 70);
      const cs = sim.civs.filter((c) => c.state !== 'gone' && c.profile !== 'passerby');
      return cs.reduce((s, c) => s + c.anger, 0) / cs.length;
    };
    expect(avgAnger(true)).toBeLessThan(avgAnger(false));
  });

  it('moyens lacrymogènes sans sommations = faute de procédure', () => {
    const sim = makeSim('m02', 5);
    sim.profile.stock.grenades = 4;
    sim.director.gasStock = 4;
    sim.unit('alpha')!.trainings.push('lacrymo');
    sim.dispatch({ t: 'gas', unitIds: ['alpha'], x: sim.unit('alpha')!.anchor.x, z: sim.unit('alpha')!.anchor.z - 20 });
    expect(sim.metrics.procedure).toBeLessThan(80);
    expect(sim.incidents.some((i) => i.kind === 'fault' && i.severity === 3)).toBe(true);
  });

  it('interpellation : injustifiée vs justifiée', () => {
    const sim = makeSim('m02', 8);
    run(sim, 5);
    const peaceful = sim.civs.find((c) => c.profile === 'peaceful')!;
    // amener la cible près d’une unité pour accélérer le test
    const u = sim.unit('alpha')!;
    peaceful.x = u.anchor.x;
    peaceful.z = u.anchor.z - 6;
    sim.dispatch({ t: 'arrest', unitIds: ['alpha'], officerIds: [], targetId: peaceful.id });
    run(sim, 15);
    expect(sim.stats.arrestsWrong).toBe(1);
    const before = sim.metrics.procedure;
    const offender = sim.civs.find((c) => c.profile === 'determined' && c.state !== 'gone')!;
    offender.offence = 0.8;
    offender.x = u.anchor.x + 3;
    offender.z = u.anchor.z - 6;
    sim.dispatch({ t: 'arrest', unitIds: ['bravo'], officerIds: [], targetId: offender.id });
    run(sim, 20);
    expect(sim.stats.arrestsJustified).toBeGreaterThanOrEqual(1);
    expect(sim.metrics.procedure).toBeGreaterThanOrEqual(before);
  });

  it('sommations : deux maximum, espacées', () => {
    const sim = makeSim('m02', 2);
    sim.dispatch({ t: 'warning' });
    sim.dispatch({ t: 'warning' });
    expect(sim.warningsGiven).toBe(1);
    run(sim, 16);
    sim.dispatch({ t: 'warning' });
    expect(sim.warningsGiven).toBe(2);
    expect(sim.dispersalOrdered).toBe(true);
  });

  it('fin de mission, rapport et carrière', () => {
    const sim = makeSim('m01', 4);
    run(sim, sim.mission.durationSec + 2);
    expect(sim.ended).not.toBeNull();
    const report = buildReport(sim);
    expect(report.objectives.length).toBe(sim.mission.objectives.length);
    expect(['S', 'A', 'B', 'C', 'D', 'E']).toContain(report.grade);
    const before = newProfile('X', 'normal');
    const after = applyReport(sim.profile, report, sim);
    expect(after.history).toHaveLength(1);
    expect(after.xp).toBeGreaterThanOrEqual(before.xp);
  });
});
