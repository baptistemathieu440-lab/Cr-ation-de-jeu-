import type { GameSim } from '../src/shared/sim';

/** Joueur automatique simple : vérifie que chaque mission est gagnable avec une stratégie raisonnable. */
const POSTS: Record<string, [number, number][]> = {
  reforme: [[520, 590], [700, 590], [900, 590], [1090, 590], [800, 470]],
  mairie: [[690, 392], [775, 392], [860, 392], [945, 392], [800, 460]],
  derby: [[1180, 500], [1180, 600], [1330, 600], [1260, 470], [1100, 560]],
  fete: [[520, 595], [700, 595], [900, 595], [1090, 595], [800, 470]],
};

export function autoplay(sim: GameSim, pid: string) {
  const posts = POSTS[sim.mission.id];
  const mySquads = sim.squads.filter((s) => s.owner === pid);
  mySquads.forEach((sq) => {
    const i = sim.squads.indexOf(sq);
    if (posts) {
      const [x, y] = posts[i % posts.length];
      if (Math.hypot(sq.tx - x, sq.ty - y) > 5) sim.command(pid, { t: 'move', squads: [sq.id], vehicles: [], x, y });
    } else if (sim.mission.route) {
      // escorte latérale du cortège
      const lead = sim.civs.filter((c) => c.group === 0 && c.state === 'normal');
      if (lead.length) {
        const cx = lead.reduce((s, c) => s + c.x, 0) / lead.length;
        const cy = lead.reduce((s, c) => s + c.y, 0) / lead.length;
        const side = i % 2 ? -1 : 1;
        if (sim.tick % 100 === 0) sim.command(pid, { t: 'move', squads: [sq.id], vehicles: [], x: cx - 60 + i * 30, y: cy + side * 70 });
      }
    }
    if (sq.action !== 'dialogue') sim.command(pid, { t: 'action', squads: [sq.id], action: 'dialogue' });
    // interpellations ciblées
    const off = sim.civs.find((c) => c.offence && c.state !== 'parti' && c.state !== 'interpelle' && Math.hypot(c.x - sq.ax, c.y - sq.ay) < 200);
    if (off) sim.command(pid, { t: 'arrest', squad: sq.id, civ: off.id });
  });
}
