import { randomBytes } from 'node:crypto';
import type { Server, Socket } from 'socket.io';
import {
  COLORS, HATS, MAX_PLAYERS, MIN_PLAYERS, sanitizeName, type Action, type ChatMessage, type Hat, type LobbyState, type Settings,
} from '../src/shared/protocol';
import { MAPS } from '../src/shared/map';
import { randomSeed } from '../src/shared/rng';
import { DT, Game } from './game';

export const RECONNECT_GRACE_MS = 90_000;
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const SEND_EVERY = 2;

interface RP {
  id: string;
  token: string;
  name: string;
  color: number;
  hat: Hat;
  socketId: string | null;
  connected: boolean;
  leftAt: number;
  budget: number;
  chatBudget: number;
}
type AckFn = (r: Record<string, unknown>) => void;
const safeAck = (a: unknown): AckFn => (typeof a === 'function' ? (a as AckFn) : () => {});

export class Room {
  hostId = '';
  players: RP[] = [];
  settings: Settings = { map: 'chateau', impostors: 1, killCooldown: 25, tasks: 5 };
  game: Game | null = null;
  chat: ChatMessage[] = [];
  emptySince = 0;
  private timer: NodeJS.Timeout | null = null;
  private chatId = 1;
  private lastPhase = '';

  constructor(readonly code: string, private io: Server) {}

  lobby(): LobbyState {
    return {
      code: this.code, hostId: this.hostId, phase: this.game ? 'game' : 'lobby', settings: this.settings,
      players: this.players.map((p) => ({ id: p.id, name: p.name, color: p.color, hat: p.hat, connected: p.connected, host: p.id === this.hostId })),
    };
  }
  broadcastLobby() {
    this.io.to(this.code).emit('lobby', this.lobby());
  }
  sock(p: RP) {
    return p.socketId ? this.io.sockets.sockets.get(p.socketId) : undefined;
  }

  addPlayer(name: string, socket: Socket): RP {
    const used = new Set(this.players.map((p) => p.color));
    const p: RP = {
      id: randomBytes(6).toString('hex'), token: randomBytes(16).toString('hex'), name: this.uniqueName(sanitizeName(name)),
      color: COLORS.findIndex((_, i) => !used.has(i)), hat: 'toque', socketId: socket.id, connected: true, leftAt: 0, budget: 60, chatBudget: 5,
    };
    if (p.color < 0) p.color = 0;
    this.players.push(p);
    if (!this.hostId) this.hostId = p.id;
    socket.join(this.code);
    this.system(`${p.name} a rejoint la cuisine.`);
    this.broadcastLobby();
    return p;
  }
  private uniqueName(n: string) {
    let name = n, k = 2;
    while (this.players.some((p) => p.name.toLowerCase() === name.toLowerCase())) name = `${n} ${k++}`;
    return name;
  }
  attach(p: RP, socket: Socket) {
    p.socketId = socket.id;
    p.connected = true;
    p.leftAt = 0;
    socket.join(this.code);
    this.system(`${p.name} est de retour.`);
    this.broadcastLobby();
  }
  detach(p: RP) {
    p.connected = false;
    p.socketId = null;
    p.leftAt = Date.now();
    this.system(`${p.name} a perdu la connexion…`);
    if (p.id === this.hostId) this.transferHost();
    this.broadcastLobby();
  }
  remove(p: RP, reason: string) {
    this.players = this.players.filter((x) => x !== p);
    this.system(`${p.name} ${reason}`);
    this.game?.removePlayer(p.id);
    if (p.id === this.hostId) this.transferHost();
    this.broadcastLobby();
  }
  private transferHost() {
    const next = this.players.find((x) => x.connected && x.id !== this.hostId) ?? this.players.find((x) => x.id !== this.hostId);
    if (next) {
      this.hostId = next.id;
      this.system(`${next.name} devient le chef de la partie.`);
    }
  }

  // ───────── chat : les fantômes ne parlent qu'aux fantômes ; pendant la partie, les vivants se taisent (sauf réunions)
  system(text: string) {
    this.post({ id: this.chatId++, from: '', color: '#b8a6d9', text });
  }
  private post(m: ChatMessage) {
    if (m.ghost && this.game) {
      for (const p of this.players) if (!this.game.get(p.id)?.alive) this.sock(p)?.emit('chat', m);
      return;
    }
    this.chat.push(m);
    if (this.chat.length > 60) this.chat.shift();
    this.io.to(this.code).emit('chat', m);
  }
  say(p: RP, raw: unknown): string | null {
    if (typeof raw !== 'string') return null;
    const text = raw.replace(/[\u0000-\u001f]/g, '').trim().slice(0, 160);
    if (!text) return null;
    if (p.chatBudget < 1) return 'Doucement ! Attendez un peu avant d’écrire.';
    const g = this.game;
    let ghost = false;
    if (g && g.phase !== 'ended') {
      const gp = g.get(p.id);
      if (gp && !gp.alive) ghost = true;
      else if (g.phase === 'play') return 'Chut ! On ne parle que pendant les réunions.';
    }
    p.chatBudget -= 1;
    this.post({ id: this.chatId++, from: p.name, color: COLORS[p.color].hex, text, ghost });
    return null;
  }

  look(p: RP, color: unknown, hat: unknown) {
    if (this.game) return;
    if (typeof color === 'number' && color >= 0 && color < COLORS.length && !this.players.some((x) => x !== p && x.color === color)) p.color = color;
    if (typeof hat === 'string' && (HATS as readonly string[]).includes(hat)) p.hat = hat as Hat;
    this.broadcastLobby();
  }
  setSettings(p: RP, s: Partial<Settings>) {
    if (p.id !== this.hostId || this.game || !s) return;
    if (typeof s.map === 'string' && MAPS.some((m) => m.id === s.map)) this.settings.map = s.map;
    if (s.impostors === 1 || s.impostors === 2) this.settings.impostors = s.impostors;
    if (typeof s.killCooldown === 'number' && [15, 20, 25, 30, 40].includes(s.killCooldown)) this.settings.killCooldown = s.killCooldown;
    if (typeof s.tasks === 'number' && s.tasks >= 3 && s.tasks <= 7) this.settings.tasks = Math.round(s.tasks);
    this.broadcastLobby();
  }

  startGame(p: RP): string | null {
    if (p.id !== this.hostId) return 'Seul le chef de la partie peut lancer.';
    if (this.game) return 'La partie est déjà lancée.';
    const active = this.players.filter((x) => x.connected);
    if (active.length > 1 && active.length < MIN_PLAYERS) return `Il faut au moins ${MIN_PLAYERS} joueurs (ou lancez seul pour l’entraînement).`;
    this.game = new Game(active.map((x) => ({ id: x.id, name: x.name, color: x.color, hat: x.hat })), this.settings, randomSeed());
    for (const x of active) this.sock(x)?.emit('g:start', this.game.startInfo(x.id));
    this.lastPhase = 'play';
    let tick = 0;
    this.timer = setInterval(() => this.tick(tick++), DT * 1000);
    this.broadcastLobby();
    return null;
  }

  private tick(n: number) {
    const g = this.game;
    if (!g) return;
    g.step();
    if (g.phase !== this.lastPhase) {
      if (g.phase === 'meeting') this.system(g.meetingText());
      this.lastPhase = g.phase;
    }
    if (n % 20 === 0) for (const p of this.players) {
      p.budget = 60;
      p.chatBudget = Math.min(5, p.chatBudget + 1);
    }
    if (n % SEND_EVERY === 0 || g.phase === 'ended') {
      for (const p of this.players) {
        const s = this.sock(p);
        if (!s || !g.get(p.id)) continue;
        s.emit('g:view', g.view(p.id), g.drainEvents(p.id));
      }
    }
    if (g.phase === 'ended' && g.result) {
      this.io.to(this.code).emit('g:end', g.result);
      this.stopTimer();
      this.game = null;
      this.lastResult = g.result;
      this.broadcastLobby();
    }
  }
  lastResult: import('../src/shared/protocol').EndResult | null = null;

  action(p: RP, a: unknown) {
    if (!this.game || p.budget < 1 || !a || typeof a !== 'object') return;
    p.budget--;
    this.game.act(p.id, a as Action);
  }
  move(p: RP, d: unknown) {
    if (!this.game || !Array.isArray(d)) return;
    this.game.move(p.id, d[0], d[1], d[2]);
  }
  stopTimer() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }
  dispose() {
    this.stopTimer();
    this.game = null;
  }
}

export class RoomManager {
  rooms = new Map<string, Room>();
  private bySocket = new Map<string, { room: Room; playerId: string }>();
  private sweeper: NodeJS.Timeout;

  constructor(private io: Server) {
    io.on('connection', (s) => this.bind(s));
    this.sweeper = setInterval(() => this.sweep(Date.now()), 5000);
  }
  close() {
    clearInterval(this.sweeper);
    for (const r of this.rooms.values()) r.dispose();
  }

  private newCode() {
    for (;;) {
      let c = '';
      for (let i = 0; i < 4; i++) c += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
      if (!this.rooms.has(c)) return c;
    }
  }

  private welcome(room: Room, p: RP) {
    const g = room.game;
    return {
      ok: true, code: room.code, token: p.token, playerId: p.id, lobby: room.lobby(), chat: room.chat,
      start: g && g.get(p.id) ? g.startInfo(p.id) : null,
    };
  }

  private ctx(s: Socket) {
    const c = this.bySocket.get(s.id);
    if (!c) return null;
    const player = c.room.players.find((p) => p.id === c.playerId);
    return player ? { room: c.room, player } : null;
  }

  private leave(s: Socket) {
    const c = this.ctx(s);
    if (!c) return;
    this.bySocket.delete(s.id);
    s.leave(c.room.code);
    c.room.remove(c.player, 'a quitté la cuisine.');
    this.cleanup(c.room);
  }
  private cleanup(room: Room) {
    if (room.players.length === 0) {
      room.dispose();
      this.rooms.delete(room.code);
    }
  }

  private bind(s: Socket) {
    s.on('room:create', (d: { name?: string }, ack: unknown) => {
      this.leave(s);
      const room = new Room(this.newCode(), this.io);
      this.rooms.set(room.code, room);
      const p = room.addPlayer(d?.name ?? '', s);
      this.bySocket.set(s.id, { room, playerId: p.id });
      safeAck(ack)(this.welcome(room, p));
    });
    s.on('room:join', (d: { code?: string; name?: string }, ack: unknown) => {
      const code = String(d?.code ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
      const room = this.rooms.get(code);
      if (!room) return safeAck(ack)({ ok: false, error: 'Aucune partie avec ce code.' });
      if (room.game) return safeAck(ack)({ ok: false, error: 'La partie a déjà commencé. Attendez la fin de la manche.' });
      if (room.players.length >= MAX_PLAYERS) return safeAck(ack)({ ok: false, error: `La partie est complète (${MAX_PLAYERS} joueurs max).` });
      this.leave(s);
      const p = room.addPlayer(d?.name ?? '', s);
      this.bySocket.set(s.id, { room, playerId: p.id });
      safeAck(ack)(this.welcome(room, p));
    });
    s.on('room:rejoin', (d: { code?: string; token?: string }, ack: unknown) => {
      const room = this.rooms.get(String(d?.code ?? '').toUpperCase());
      const p = room?.players.find((x) => x.token === d?.token);
      if (!room || !p) return safeAck(ack)({ ok: false, error: 'Impossible de reprendre : la partie n’existe plus.' });
      if (p.socketId && p.socketId !== s.id) this.bySocket.delete(p.socketId);
      room.attach(p, s);
      this.bySocket.set(s.id, { room, playerId: p.id });
      safeAck(ack)(this.welcome(room, p));
    });
    s.on('room:leave', () => this.leave(s));
    s.on('lobby:look', (d: { color?: unknown; hat?: unknown }) => {
      const c = this.ctx(s);
      c?.room.look(c.player, d?.color, d?.hat);
    });
    s.on('lobby:settings', (d: Partial<Settings>) => {
      const c = this.ctx(s);
      c?.room.setSettings(c.player, d);
    });
    s.on('lobby:start', (_: unknown, ack: unknown) => {
      const c = this.ctx(s);
      if (!c) return safeAck(ack)({ ok: false, error: 'Vous n’êtes pas dans une partie.' });
      const err = c.room.startGame(c.player);
      safeAck(ack)(err ? { ok: false, error: err } : { ok: true });
    });
    s.on('g:move', (d: unknown) => {
      const c = this.ctx(s);
      if (c) c.room.move(c.player, d);
    });
    s.on('g:act', (a: unknown) => {
      const c = this.ctx(s);
      if (c) c.room.action(c.player, a);
    });
    s.on('chat:send', (text: unknown, ack: unknown) => {
      const c = this.ctx(s);
      const err = c ? c.room.say(c.player, text) : null;
      safeAck(ack)(err ? { ok: false, error: err } : { ok: true });
    });
    s.on('disconnect', () => {
      const c = this.ctx(s);
      this.bySocket.delete(s.id);
      if (c && c.player.socketId === s.id) c.room.detach(c.player);
    });
  }

  sweep(now: number) {
    for (const room of [...this.rooms.values()]) {
      for (const p of [...room.players]) if (!p.connected && now - p.leftAt > RECONNECT_GRACE_MS) room.remove(p, 'n’est pas revenu(e) et quitte la partie.');
      this.cleanup(room);
    }
  }
}
