import { test } from 'vitest';
import { makeSim, run } from '../tests/helpers';
import { MISSIONS } from '../src/missions/defs';
test('balance', () => {
  for (const m of MISSIONS) {
    const sim = makeSim(m.id, 7);
    const t0 = performance.now();
    run(sim, m.durationSec + 5);
    const ms = performance.now() - t0;
    const s = sim.stats;
    process.stderr.write([m.id, 'civs', sim.civs.length, 'ended', sim.ended?.success, sim.ended?.reason, 't', sim.time.toFixed(0),
      'T', sim.metrics.tension.toFixed(0), 'peak', s.peakTension.toFixed(0), 'inj', s.civInjured, s.civSerious, 'proj', s.projectiles,
      'intr', JSON.stringify(s.intrusions), 'shop', sim.shopDamagePct().toFixed(0), 'cost', sim.metrics.cost, '/', m.budget, 'ms', ms.toFixed(0), 'perTick', (ms/(sim.time*20)).toFixed(2)].join(' ') + '\n');
  }
}, 600000);
