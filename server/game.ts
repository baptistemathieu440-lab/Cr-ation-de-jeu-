import { Grid, RANGE, SPEED, VISION, getMap, placeName, spawnPoint, type MapDef } from '../src/shared/map';
import {
  KILL_INFO, type Action, type BodyView, type EndResult, type GameEvent, type Hat, type KillStyle, type Power, type PView, type Role, type Settings, type StartInfo, type View,
} from '../src/shared/protocol';
import { Rng } from '../src/shared/rng';

/**
 * Règles de COUP D'POÊLE, côté serveur (autoritaire). Aucune dépendance réseau : testable directement.
 */
export const DT = 1 / 20;
export const TIMES = { discussion: 15, vote: 30, eject: 6, firstKill: 12, sabCd: 35, lights: 60, fire: 40, bellCd: 15, stun: 3 };
const KILL_STYLES: KillStyle[] = ['poele', 'rouleau', 'friteuse', 'enclume'];
const POWERS: Power[] = ['bouclier', 'turbo', 'flair', 'radar'];

export interface GamePlayerInit {
  id: string;
  name: string;
  color: number;
  hat: Hat;
}

interface GP extends GamePlayerInit {
  role: Role;
  alive: boolean;
  x: number;
  y: number;
  f: number;
  moving: number;
  movedAt: number;
  tp: number;
  killCd: number;
  powerCd: number;
  powerOn: number;
  powerUsed: boolean;
  power: Power | null;
  shield: boolean;
  bells: number;
  tasks: number[];
  done: Set<number>;
  stun: number;
  hidden: number;
  lastKillAt: number;
  score: number;
  kills: number;
  removed: boolean;
}

export class Game {
  readonly map: MapDef;
  readonly grid: Grid;
  readonly players: GP[] = [];
  bodies: BodyView[] = [];
  phase: View['phase'] = 'play';
  t = 0;
  lights = 0;
  fire = 0;
  fixed = new Set<string>();
  sabCd = 10;
  lastMeetingAt = 0;
  meeting: { caller: string; body: string | null; stage: 'discussion' | 'vote'; left: number; votes: Map<string, string> } | null = null;
  eject: { id: string | null; text: string; wasFrite: boolean; left: number } | null = null;
  revealed = new Set<string>();
  result: EndResult | null = null;
  readonly training: boolean;
  private events = new Map<string, GameEvent[]>();
  private rng: Rng;

  constructor(init: GamePlayerInit[], readonly settings: Settings, seed: number) {
    this.rng = new Rng(seed);
    this.map = getMap(settings.map);
    this.grid = new Grid(this.map);
    const n = init.length;
    this.training = n < 3;
    const nImp = this.training ? 0 : Math.max(1, Math.min(settings.impostors, Math.floor((n - 1) / 2)));
    const order = this.rng.shuffle(init.map((_, i) => i));
    const frites = new Set(order.slice(0, nImp));
    init.forEach((p, i) => {
      const sp = spawnPoint(this.map, i, n);
      const role: Role = frites.has(i) ? 'frite' : 'patate';
      const tasks = this.rng.shuffle(this.map.stations.map((s) => s.id)).slice(0, Math.min(this.map.stations.length, settings.tasks));
      this.players.push({
        ...p, role, alive: true, x: sp.x, y: sp.y, f: 1, moving: 0, movedAt: 0, tp: 0,
        killCd: TIMES.firstKill, powerCd: 0, powerOn: 0, powerUsed: false, power: role === 'patate' ? this.rng.pick(POWERS) : null,
        shield: false, bells: 1, tasks, done: new Set(), stun: 0, hidden: 0, lastKillAt: -999, score: 0, kills: 0, removed: false,
      });
    });
    for (const p of this.players) p.shield = p.power === 'bouclier';
  }

  // ───────────────────────────── utilitaires
  get(id: string) {
    return this.players.find((p) => p.id === id);
  }
  private dist(a: { x: number; y: number }, b: { x: number; y: number }) {
    return Math.hypot(a.x - b.x, a.y - b.y);
  }
  private emit(ids: string[] | 'all', ev: GameEvent) {
    const list = ids === 'all' ? this.players.map((p) => p.id) : ids;
    for (const id of list) {
      const q = this.events.get(id) ?? [];
      q.push(ev);
      this.events.set(id, q);
    }
  }
  drainEvents(id: string) {
    const q = this.events.get(id) ?? [];
    this.events.delete(id);
    return q;
  }
  private info(id: string, text: string) {
    this.emit([id], { k: 'info', text });
  }
  private alive(role?: Role) {
    return this.players.filter((p) => p.alive && !p.removed && (!role || p.role === role));
  }
  private visionOf(p: GP) {
    if (p.role === 'frite') return VISION.impostor;
    return this.lights > 0 ? VISION.dark : VISION.crew;
  }
  get taskBar() {
    let total = 0, done = 0;
    for (const p of this.players) {
      if (p.role !== 'patate' || p.removed) continue;
      total += p.tasks.length;
      done += p.done.size;
    }
    return total ? done / total : 0;
  }

  startInfo(id: string): StartInfo {
    const p = this.get(id)!;
    return {
      mapId: this.map.id,
      role: p.role,
      mates: p.role === 'frite' ? this.players.filter((x) => x.role === 'frite' && x.id !== id).map((x) => x.id) : [],
      tasks: p.tasks,
      power: p.power,
      training: this.training,
      players: this.players.map((x) => ({ id: x.id, name: x.name, color: x.color, hat: x.hat })),
    };
  }

  // ───────────────────────────── boucle
  step(dt = DT) {
    if (this.phase === 'ended') return;
    this.t += dt;
    for (const p of this.players) {
      p.killCd = Math.max(0, p.killCd - (this.phase === 'play' ? dt : 0));
      p.powerCd = Math.max(0, p.powerCd - dt);
      p.powerOn = Math.max(0, p.powerOn - dt);
      p.stun = Math.max(0, p.stun - dt);
      p.hidden = Math.max(0, p.hidden - dt);
      if (this.t - p.movedAt > 0.25) p.moving = 0;
    }
    if (this.phase === 'play') {
      if (this.lights <= 0 && this.fire <= 0) this.sabCd = Math.max(0, this.sabCd - dt);
      if (this.lights > 0) {
        this.lights -= dt;
        if (this.lights <= 0) {
          this.lights = 0;
          this.emit('all', { k: 'fixed', kind: 'lumiere' });
        }
      }
      if (this.fire > 0) {
        this.fire -= dt;
        if (this.fire <= 0) {
          this.fire = 0;
          return this.end('frite', 'La friteuse a explosé ! La cuisine est en flammes.');
        }
      }
    } else if (this.phase === 'meeting' && this.meeting) {
      const m = this.meeting;
      m.left -= dt;
      if (m.stage === 'discussion' && m.left <= 0) {
        m.stage = 'vote';
        m.left = TIMES.vote;
      } else if (m.stage === 'vote' && (m.left <= 0 || this.alive().every((p) => m.votes.has(p.id)))) this.resolveVote();
    } else if (this.phase === 'eject' && this.eject) {
      this.eject.left -= dt;
      if (this.eject.left <= 0) this.resume();
    }
  }

  // ───────────────────────────── déplacements
  move(id: string, x: unknown, y: unknown, f: unknown) {
    const p = this.get(id);
    if (!p || p.removed || this.phase !== 'play' || typeof x !== 'number' || typeof y !== 'number' || !isFinite(x) || !isFinite(y)) return;
    if (p.stun > 0 || p.hidden > 0) return;
    const elapsed = Math.min(1, this.t - p.movedAt);
    const speed = SPEED * (p.powerOn > 0 && p.power === 'turbo' ? 1.7 : 1) * (p.alive ? 1 : 1.2);
    const max = speed * elapsed * 1.4 + 26;
    const d = Math.hypot(x - p.x, y - p.y);
    const ok = d <= max && (p.alive ? this.grid.fits(x, y) : x >= 0 && y >= 0 && x <= this.map.w && y <= this.map.h);
    p.movedAt = this.t;
    if (!ok) {
      p.tp++;
      return;
    }
    if (d > 0.5) p.moving = 1;
    p.x = x;
    p.y = y;
    if (f === -1 || f === 1) p.f = f;
  }

  // ───────────────────────────── actions
  act(id: string, a: Action) {
    const p = this.get(id);
    if (!p || p.removed || !a || typeof a !== 'object') return;
    if (a.t === 'vote') return this.vote(p, a.target);
    if (this.phase !== 'play') return;
    switch (a.t) {
      case 'task':
        return this.task(p, a.station);
      case 'kill':
        return this.kill(p, a.target);
      case 'report':
        return this.report(p, a.body);
      case 'bell':
        return this.bell(p);
      case 'vent':
        return this.vent(p);
      case 'sabotage':
        return this.sabotage(p, a.kind);
      case 'fix':
        return this.fix(p, a.point);
      case 'power':
        return this.usePower(p, a.target);
    }
  }

  private task(p: GP, station: unknown) {
    const s = this.map.stations.find((x) => x.id === station);
    if (!s || p.role !== 'patate' || !p.tasks.includes(s.id) || p.done.has(s.id) || this.dist(p, s) > RANGE.use + 20) return;
    p.done.add(s.id);
    p.score += 10;
    this.emit([p.id], { k: 'task', station: s.id });
    if (this.taskBar >= 1) this.end('patate', 'Toutes les tâches sont faites : le banquet du Roi Brocoli est servi !');
  }

  private kill(p: GP, targetId: unknown) {
    const v = this.players.find((x) => x.id === targetId);
    if (p.role !== 'frite' || !p.alive || p.killCd > 0 || p.stun > 0 || p.hidden > 0) return;
    if (!v || !v.alive || v.removed || v.role === 'frite' || this.dist(p, v) > RANGE.kill + 10) return;
    p.killCd = this.settings.killCooldown;
    const witnesses = this.alive().filter((w) => w !== p && w !== v && this.dist(w, v) <= this.visionOf(w)).map((w) => w.id);
    if (v.shield) {
      v.shield = false;
      p.stun = TIMES.stun;
      p.tp++;
      this.emit([p.id, v.id, ...witnesses], { k: 'blocked', x: v.x, y: v.y });
      this.info(v.id, '🛡️ Une Frite Masquée a tenté de vous aplatir ! Votre couvercle blindé vous a sauvé.');
      this.info(p.id, '🛡️ Raté ! Cette patate avait un couvercle blindé. Vous êtes sonné(e).');
      return;
    }
    const style = this.rng.pick(KILL_STYLES);
    v.alive = false;
    this.bodies.push({ id: v.id, x: Math.round(v.x), y: Math.round(v.y), style });
    p.x = v.x;
    p.y = v.y;
    p.tp++;
    p.lastKillAt = this.t;
    p.kills++;
    p.score += 25;
    this.emit([p.id, v.id, ...witnesses], { k: 'kill', x: v.x, y: v.y, style, victim: v.id });
    this.info(v.id, `💀 Vous avez été ${KILL_INFO[style].verb} par ${p.name} ! Vous êtes un fantôme : finissez vos tâches pour aider votre équipe.`);
    this.checkWin();
  }

  private report(p: GP, bodyId: unknown) {
    const b = this.bodies.find((x) => x.id === bodyId);
    if (!p.alive || !b || this.dist(p, b) > RANGE.report + 15) return;
    this.startMeeting(p, b.id);
  }

  private bell(p: GP) {
    if (!p.alive || p.bells <= 0 || this.dist(p, this.map.bell) > RANGE.bell + 15) return;
    if (this.fire > 0) return this.info(p.id, '🔥 Impossible de sonner la cloche pendant un incendie !');
    if (this.t - this.lastMeetingAt < TIMES.bellCd) return this.info(p.id, `⏳ La cloche se recharge (${Math.ceil(TIMES.bellCd - (this.t - this.lastMeetingAt))} s).`);
    p.bells--;
    this.startMeeting(p, null);
  }

  private vent(p: GP) {
    if (p.role !== 'frite' || !p.alive || p.stun > 0) return;
    const v = this.map.vents.find((x) => this.dist(p, x) <= RANGE.vent + 15);
    if (!v) return;
    const group = this.map.vents.filter((x) => x.group === v.group);
    const next = group[(group.indexOf(v) + 1) % group.length];
    p.x = next.x;
    p.y = next.y;
    p.tp++;
    p.hidden = 0.7;
  }

  private sabotage(p: GP, kind: unknown) {
    if (p.role !== 'frite' || !p.alive || this.sabCd > 0 || this.lights > 0 || this.fire > 0) return;
    if (kind === 'lumiere') {
      this.lights = TIMES.lights;
      this.emit('all', { k: 'sabotage', kind: 'lumiere' });
    } else if (kind === 'feu') {
      this.fire = TIMES.fire;
      this.fixed.clear();
      this.emit('all', { k: 'sabotage', kind: 'feu' });
    } else return;
    this.sabCd = TIMES.sabCd;
  }

  private fix(p: GP, pointId: unknown) {
    const fp = this.map.fixPoints.find((x) => x.id === pointId);
    if (!fp || !p.alive || this.dist(p, fp) > RANGE.fix + 20) return;
    if (fp.kind === 'lumiere' && this.lights > 0) {
      this.lights = 0;
      this.emit('all', { k: 'fixed', kind: 'lumiere' });
    } else if (fp.kind === 'feu' && this.fire > 0) {
      this.fixed.add(fp.id);
      if (this.map.fixPoints.filter((x) => x.kind === 'feu').every((x) => this.fixed.has(x.id))) {
        this.fire = 0;
        this.fixed.clear();
        this.emit('all', { k: 'fixed', kind: 'feu' });
      }
    }
  }

  private usePower(p: GP, targetId?: string) {
    if (!p.alive || !p.power) return;
    if ((p.power === 'turbo' || p.power === 'radar') && p.powerCd <= 0) {
      p.powerOn = p.power === 'turbo' ? 4 : 6;
      p.powerCd = p.power === 'turbo' ? 20 : 40;
    } else if (p.power === 'flair' && !p.powerUsed) {
      const t = this.players.find((x) => x.id === targetId && x.alive && x !== p && this.dist(p, x) <= RANGE.power + 20);
      if (!t) return this.info(p.id, '👃 Approchez-vous d’un joueur pour le renifler.');
      p.powerUsed = true;
      this.info(
        p.id,
        t.role === 'frite' && this.t - t.lastKillAt <= 40 ? `👃 ${t.name} sent FORT la friture… Très suspect !` : `👃 ${t.name} sent juste la bonne patate. Rien de récent.`,
      );
    }
  }

  // ───────────────────────────── réunions
  private startMeeting(caller: GP, body: string | null) {
    this.phase = 'meeting';
    this.meeting = { caller: caller.id, body, stage: 'discussion', left: TIMES.discussion, votes: new Map() };
    for (const p of this.players) if (!p.alive) this.revealed.add(p.id);
    this.lights = 0;
    this.fire = 0;
    this.fixed.clear();
    this.emit('all', { k: 'meeting', caller: caller.id, body });
  }

  private vote(p: GP, target: unknown) {
    const m = this.meeting;
    if (this.phase !== 'meeting' || !m || m.stage !== 'vote' || !p.alive || m.votes.has(p.id)) return;
    if (target !== 'skip' && !this.players.some((x) => x.id === target && x.alive && !x.removed)) return;
    m.votes.set(p.id, target as string);
  }

  private resolveVote() {
    const m = this.meeting!;
    const count = new Map<string, number>();
    for (const v of m.votes.values()) count.set(v, (count.get(v) ?? 0) + 1);
    let best: string | null = null, max = 0, tie = false;
    for (const [k, c] of count) {
      if (c > max) {
        max = c;
        best = k;
        tie = false;
      } else if (c === max) tie = true;
    }
    const outId = !tie && best && best !== 'skip' ? best : null;
    const out = outId ? this.get(outId)! : null;
    for (const [voter, target] of m.votes) {
      const t = this.get(target);
      const v = this.get(voter);
      if (!t || !v || v.role !== 'patate') continue;
      v.score += t.role === 'frite' ? 15 : -5;
    }
    let text: string;
    if (!out) text = tie ? 'Égalité ! Personne n’est éjecté. La cuisine reste tendue…' : 'Personne n’est éjecté. On garde un œil sur tout le monde…';
    else {
      out.alive = false;
      this.revealed.add(out.id);
      text = out.role === 'frite' ? `${out.name} était une Frite Masquée ! 🍟` : `${out.name} était une vraie patate… 🥔 Oups.`;
    }
    const left = this.alive('frite').length;
    if (!this.training) text += `  ·  Il reste ${left} Frite${left > 1 ? 's' : ''} Masquée${left > 1 ? 's' : ''}.`;
    this.meeting = null;
    this.phase = 'eject';
    this.eject = { id: out?.id ?? null, text, wasFrite: out?.role === 'frite', left: TIMES.eject };
  }

  private resume() {
    this.eject = null;
    this.phase = 'play';
    this.bodies = [];
    this.lastMeetingAt = this.t;
    const alive = this.players.filter((p) => !p.removed);
    alive.forEach((p, i) => {
      const sp = spawnPoint(this.map, i, alive.length);
      p.x = sp.x;
      p.y = sp.y;
      p.tp++;
      p.hidden = 0;
      p.stun = 0;
      if (p.role === 'frite') p.killCd = this.settings.killCooldown;
    });
    this.sabCd = Math.max(this.sabCd, 12);
    this.checkWin();
  }

  // ───────────────────────────── fin
  private checkWin() {
    if (this.phase === 'ended' || this.training) return;
    const f = this.alive('frite').length, c = this.alive('patate').length;
    if (f === 0) this.end('patate', 'Toutes les Frites Masquées ont été démasquées !');
    else if (f >= c) this.end('frite', 'Les Frites Masquées sont aussi nombreuses que les patates : la cuisine leur appartient !');
  }

  removePlayer(id: string) {
    const p = this.get(id);
    if (!p || p.removed) return;
    p.removed = true;
    p.alive = false;
    this.revealed.add(id);
    this.meeting?.votes.delete(id);
    if (this.taskBar >= 1 && this.phase !== 'ended' && this.players.some((x) => x.role === 'patate' && !x.removed)) {
      this.end('patate', 'Toutes les tâches sont faites : le banquet du Roi Brocoli est servi !');
      return;
    }
    this.checkWin();
    if (this.players.every((x) => x.removed)) this.end('patate', 'Tout le monde est parti.');
  }

  private end(winner: EndResult['winner'], reason: string) {
    if (this.phase === 'ended') return;
    this.phase = 'ended';
    this.meeting = null;
    this.eject = null;
    for (const p of this.players) {
      if (p.role === winner) p.score += 50;
      if (p.alive) p.score += 10;
    }
    this.result = {
      winner, reason, training: this.training,
      players: this.players.map((p) => ({ id: p.id, name: p.name, color: p.color, hat: p.hat, role: p.role, alive: p.alive, score: p.score, kills: p.kills, tasks: p.done.size })),
    };
  }

  // ───────────────────────────── vue par joueur
  view(id: string): View {
    const me = this.get(id)!;
    const ghost = !me.alive;
    const vision = this.visionOf(me);
    const radar = me.power === 'radar' && me.powerOn > 0;
    const meetingLike = this.phase !== 'play';
    const players: PView[] = [];
    for (const p of this.players) {
      if (p.removed && p !== me) continue;
      const pv: PView = { id: p.id, x: Math.round(p.x), y: Math.round(p.y), f: p.f, m: p.moving };
      if (p.stun > 0) pv.s = 1;
      if (p === me) {
        if (ghost) pv.g = 1;
        players.push(pv);
        continue;
      }
      if (!p.alive) {
        if (ghost && !p.removed) players.push({ ...pv, g: 1 });
        continue;
      }
      if (ghost || meetingLike) {
        players.push(pv);
        continue;
      }
      if (p.hidden > 0) continue;
      if (radar || this.dist(me, p) <= vision + 40) players.push(pv);
    }
    const bodies = ghost || meetingLike ? this.bodies : this.bodies.filter((b) => this.dist(me, b) <= vision + 40);
    const known = new Set(this.revealed);
    if (ghost) for (const p of this.players) if (!p.alive) known.add(p.id);
    const m = this.meeting;
    return {
      t: Math.round(this.t * 10) / 10,
      phase: this.phase,
      players,
      bodies,
      bar: this.taskBar,
      lights: this.lights > 0,
      fire: Math.ceil(this.fire),
      fixed: [...this.fixed],
      me: {
        x: Math.round(me.x), y: Math.round(me.y), tp: me.tp, alive: me.alive, killCd: Math.ceil(me.killCd), sabCd: Math.ceil(this.sabCd),
        powerCd: Math.ceil(me.powerCd), powerOn: Math.ceil(me.powerOn), powerUsed: me.powerUsed, shield: me.shield, bells: me.bells,
        done: [...me.done], stun: Math.ceil(me.stun),
      },
      meeting: m
        ? {
            caller: m.caller, body: m.body, stage: m.stage, left: Math.ceil(m.left), voted: [...m.votes.keys()],
            myVote: m.votes.get(id) ?? null, alive: this.alive().map((p) => p.id),
          }
        : null,
      eject: this.eject ? { ...this.eject, left: Math.ceil(this.eject.left) } : null,
      alive: this.players.filter((p) => !p.removed && !known.has(p.id)).map((p) => p.id),
      dead: [...known],
    };
  }

  /** texte de réunion : où le corps a été retrouvé */
  meetingText() {
    const m = this.meeting;
    if (!m) return '';
    const c = this.get(m.caller)!;
    if (!m.body) return `🔔 ${c.name} a sonné la cloche d’urgence !`;
    const b = this.bodies.find((x) => x.id === m.body);
    const v = this.get(m.body)!;
    return `🚨 ${c.name} a retrouvé ${v.name} ${b ? KILL_INFO[b.style].verb : 'éliminé(e)'} (${b ? placeName(this.map, b.x, b.y) : '?'}) !`;
  }
}
