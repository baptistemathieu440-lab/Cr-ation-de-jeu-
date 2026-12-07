import { newProfile } from '../src/game/profile';
import { missionById } from '../src/missions/defs';
import { Simulation } from '../src/sim/Simulation';

export function makeSim(missionId: string, seed = 42, units = ['alpha', 'bravo', 'med']) {
  const profile = newProfile('Test', 'normal');
  const mission = missionById(missionId)!;
  const vehicleIds = profile.fleet.map((f) => f.id);
  return new Simulation({ mission, profile, deployment: { unitIds: units, vehicleIds }, seed, weather: mission.weather[0], maxCrowd: 300 });
}

export function run(sim: Simulation, seconds: number, onStep?: (t: number) => void) {
  const steps = Math.round(seconds * 20);
  for (let i = 0; i < steps; i++) {
    sim.step();
    onStep?.(sim.time);
    if (sim.ended && sim.time > sim.endAt) break;
  }
}
