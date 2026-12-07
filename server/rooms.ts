import { randomBytes } from 'node:crypto';
import type { Server, Socket } from 'socket.io';
import { missionById, MISSIONS } from '../src/shared/missions';
import {
  MAX_PLAYERS, PLAYER_COLORS, sanitizeName, type ChatMessage, type Command, type GameResult, type LobbyState, type PlayerInfo, type StartInfo,
} from '../src/shared/protocol';
import { randomSeed } from '../src/shared/rng';
import { DT, GameSim } from '../src/shared/sim';
import type { Leaderboard } from './leaderboard';

/** Délai avant qu'un joueur déconnecté soit retiré (reconnexion possible avant) */
export const RECONNECT_GRACE_MS = 120_000;
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

interface RoomPlayer {
  id: string;
  token: string;
  name: string;
  color: string;
  socketId: string | null;
  connected: boolean;
  leftAt: number;
  cmdBudget: number;
  chatBudget: number;
}

type Ack = (res: Record<string, unknown>) => void;

export class Room {
  hostId = '';
  missionId = MISSIONS[0].id;
  phase: LobbyState['phase'] = 'lobby';
  players: RoomPlayer[] = [];
  sim: GameSim | null = null;
  start: StartInfo | null = null;
  result: GameResult | null = null;
  chat: ChatMessage[] = [];
  emptySince = 0;
  private timer: NodeJS.Timeout | null = null;
  private chatId = 1;

  constructor(readonly code: string, private io: Server, private board: Leaderboard) {}

  lobby(): LobbyState {
    return { code: this.code, hostId: this.hostId, missionId: this.missionId, phase: this.phase, players: this.players.map((p) => this.info(p)) };
  }
  private info(p: RoomPlayer): PlayerInfo {
    return { id: p.id, name: p.name, color: p.color, connected: p.connected, host: p.id === this.hostId };
  }
  broadcastLobby() {
    this.io.to(this.code).emit('lobby', this.lobby());
  }

  addPlayer(name: string, socket: Socket): RoomPlayer {
    const used = new Set(this.players.map((p) => p.color));
    const p: RoomPlayer = {
      id: randomBytes(6).toString('hex'), token: randomBytes(16).toString('hex'), name: this.uniqueName(sanitizeName(name)),
      color: PLAYER_COLORS.find((c) => !used.has(c)) ?? PLAYER_COLORS[0], socketId: socket.id, connected: true, leftAt: 0, cmdBudget: 40, chatBudget: 5,
    };
    this.players.push(p);
    if (!this.hostId) this.hostId = p.id;
    socket.join(this.code);
    this.system(`${p.name} a rejoint la partie.`);
    this.broadcastLobby();
    return p;
  }

  private uniqueName(n: string) {
    let name = n;
    let k = 2;
    while (this.players.some((p) => p.name === name)) name = `${n} ${k++}`;
    return name;
  }

  attach(p: RoomPlayer, socket: Socket) {
    p.socketId = socket.id;
    p.connected = true;
    p.leftAt = 0;
    socket.join(this.code);
    this.system(`${p.name} est de retour.`);
    this.broadcastLobby();
  }

  detach(p: RoomPlayer) {
    p.connected = false;
    p.socketId = null;
    p.leftAt = Date.now();
    this.system(`${p.name} s’est déconnecté(e)… (reconnexion possible pendant 2 min)`);
    if (p.id === this.hostId) this.transferHost();
    this.broadcastLobby();
  }

  remove(p: RoomPlayer, reason: string) {
    this.players = this.players.filter((x) => x !== p);
    this.system(`${p.name} ${reason}`);
    if (this.sim && this.players.length) {
      const heir = this.players.find((x) => x.connected) ?? this.players[0];
      this.sim.reassign(p.id, heir.id);
      this.system(`Les unités de ${p.name} passent sous le contrôle de ${heir.name}.`);
    }
    if (p.id === this.hostId) this.transferHost();
    this.broadcastLobby();
  }

  private transferHost() {
    const next = this.players.find((x) => x.connected && x.id !== this.hostId);
    if (next) {
      this.hostId = next.id;
      this.system(`${next.name} devient l’hôte de la partie.`);
    }
  }

  system(text: string) {
    this.pushChat({ id: this.chatId++, from: '', color: '#9fb3c8', text, at: Date.now() });
  }

  pushChat(m: ChatMessage) {
    this.chat.push(m);
    if (this.chat.length > 60) this.chat.shift();
    this.io.to(this.code).emit('chat', m);
  }

  say(p: RoomPlayer, raw: unknown) {
    if (typeof raw !== 'string') return;
    const text = raw.replace(/[\u0000-\u001f]/g, '').trim().slice(0, 200);
    if (!text || p.chatBudget < 1) return;
    p.chatBudget -= 1;
    this.pushChat({ id: this.chatId++, from: p.name, color: p.color, text, at: Date.now() });
  }

  setMission(p: RoomPlayer, id: unknown) {
    if (p.id !== this.hostId || this.phase === 'playing' || typeof id !== 'string' || !MISSIONS.some((m) => m.id === id)) return;
    this.missionId = id;
    this.broadcastLobby();
  }

  startGame(p: RoomPlayer): string | null {
    if (p.id !== this.hostId) return 'Seul l’hôte peut lancer la partie.';
    if (this.phase === 'playing') return 'Partie déjà en cours.';
    const active = this.players.filter((x) => x.connected);
    const seed = randomSeed();
    this.sim = new GameSim(this.missionId, active.map((x) => ({ id: x.id, name: x.name, color: x.color })), seed);
    // les joueurs déconnectés au lancement ne reçoivent pas d'unités
    this.start = { missionId: this.missionId, seed, solo: false, players: this.players.map((x) => this.info(x)) };
    this.result = null;
    this.phase = 'playing';
    this.io.to(this.code).emit('game:start', this.start);
    this.system(`Mission lancée : ${missionById(this.missionId).title}. Bonne chance !`);
    this.broadcastLobby();
    let tick = 0;
    this.timer = setInterval(() => {
      const sim = this.sim;
      if (!sim) return;
      sim.step();
      tick++;
      for (const pl of this.players) {
        pl.cmdBudget = Math.min(40, pl.cmdBudget + 1);
        if (tick % 20 === 0) pl.chatBudget = Math.min(5, pl.chatBudget + 1);
      }
      if (tick % 2 === 0 || sim.ended) this.io.to(this.code).emit('game:snap', sim.snapshot());
      if (sim.ended) this.end();
    }, DT * 1000);
    return null;
  }

  private end() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    const r = this.sim?.result;
    if (!r) return;
    this.result = r;
    this.phase = 'ended';
    this.io.to(this.code).emit('game:end', r);
    this.board.add({ missionId: r.missionId, score: r.score, stars: r.stars, players: r.players.map((x) => x.name), mode: r.players.length > 1 ? 'multi' : 'solo', date: Date.now() });
    this.broadcastLobby();
  }

  backToLobby(p: RoomPlayer) {
    if (p.id !== this.hostId || this.phase === 'playing') return;
    this.phase = 'lobby';
    this.sim = null;
    this.start = null;
    this.broadcastLobby();
  }

  command(p: RoomPlayer, cmd: unknown) {
    if (!this.sim || this.phase !== 'playing' || p.cmdBudget < 1) return;
    if (!cmd || typeof cmd !== 'object' || typeof (cmd as Command).t !== 'string') return;
    p.cmdBudget -= 1;
    try {
      this.sim.command(p.id, cmd as Command);
    } catch (err) {
      console.warn('Ordre invalide ignoré', err);
    }
  }

  dispose() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }
}

export class RoomManager {
  rooms = new Map<string, Room>();
  private bySocket = new Map<string, { room: Room; playerId: string }>();

  constructor(private io: Server, private board: Leaderboard) {
    io.on('connection', (s) => this.bind(s));
    setInterval(() => this.sweep(), 5000).unref();
  }

  private newCode() {
    for (;;) {
      let c = '';
      const b = randomBytes(5);
      for (let i = 0; i < 5; i++) c += CODE_CHARS[b[i] % CODE_CHARS.length];
      if (!this.rooms.has(c)) return c;
    }
  }

  private ctx(s: Socket) {
    const e = this.bySocket.get(s.id);
    if (!e) return null;
    const p = e.room.players.find((x) => x.id === e.playerId);
    return p ? { room: e.room, player: p } : null;
  }

  private welcome(room: Room, p: RoomPlayer) {
    return { ok: true, code: room.code, token: p.token, playerId: p.id, lobby: room.lobby(), chat: room.chat, start: room.phase === 'playing' ? room.start : null, result: room.phase === 'ended' ? room.result : null };
  }

  private bind(s: Socket) {
    const safeAck = (ack: unknown): Ack => (typeof ack === 'function' ? (ack as Ack) : () => {});
    s.on('room:create', (data: { name?: string }, ack: unknown) => {
      this.leave(s);
      const room = new Room(this.newCode(), this.io, this.board);
      this.rooms.set(room.code, room);
      const p = room.addPlayer(data?.name ?? '', s);
      this.bySocket.set(s.id, { room, playerId: p.id });
      safeAck(ack)(this.welcome(room, p));
    });
    s.on('room:join', (data: { code?: string; name?: string }, ack: unknown) => {
      const code = String(data?.code ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
      const room = this.rooms.get(code);
      if (!room) return safeAck(ack)({ ok: false, error: 'Aucune partie avec ce code.' });
      if (room.phase === 'playing') return safeAck(ack)({ ok: false, error: 'La partie a déjà commencé. Attendez la fin de la mission.' });
      if (room.players.length >= MAX_PLAYERS) return safeAck(ack)({ ok: false, error: 'La partie est complète (8 joueurs max).' });
      this.leave(s);
      const p = room.addPlayer(data?.name ?? '', s);
      this.bySocket.set(s.id, { room, playerId: p.id });
      safeAck(ack)(this.welcome(room, p));
    });
    s.on('room:rejoin', (data: { code?: string; token?: string }, ack: unknown) => {
      const room = this.rooms.get(String(data?.code ?? ''));
      const p = room?.players.find((x) => x.token === data?.token);
      if (!room || !p) return safeAck(ack)({ ok: false, error: 'Impossible de reprendre la partie (expirée).' });
      if (p.socketId && p.socketId !== s.id) this.bySocket.delete(p.socketId);
      room.attach(p, s);
      this.bySocket.set(s.id, { room, playerId: p.id });
      safeAck(ack)(this.welcome(room, p));
      if (room.sim && room.phase === 'playing') s.emit('game:snap', room.sim.snapshot());
    });
    s.on('room:leave', () => this.leave(s));
    s.on('lobby:mission', (id: unknown) => {
      const c = this.ctx(s);
      c?.room.setMission(c.player, id);
    });
    s.on('lobby:start', (_: unknown, ack: unknown) => {
      const c = this.ctx(s);
      if (!c) return safeAck(ack)({ ok: false, error: 'Pas dans une partie.' });
      const err = c.room.startGame(c.player);
      safeAck(ack)(err ? { ok: false, error: err } : { ok: true });
    });
    s.on('lobby:back', () => {
      const c = this.ctx(s);
      c?.room.backToLobby(c.player);
    });
    s.on('game:cmd', (cmd: unknown) => {
      const c = this.ctx(s);
      c?.room.command(c.player, cmd);
    });
    s.on('chat:send', (text: unknown) => {
      const c = this.ctx(s);
      c?.room.say(c.player, text);
    });
    s.on('disconnect', () => {
      const c = this.ctx(s);
      this.bySocket.delete(s.id);
      if (c && c.player.socketId === s.id) c.room.detach(c.player);
    });
  }

  private leave(s: Socket) {
    const c = this.ctx(s);
    this.bySocket.delete(s.id);
    if (!c) return;
    s.leave(c.room.code);
    c.room.remove(c.player, 'a quitté la partie.');
    if (!c.room.players.length) this.drop(c.room);
  }

  private drop(room: Room) {
    room.dispose();
    this.rooms.delete(room.code);
  }

  /** Retire les joueurs déconnectés depuis trop longtemps et les salons vides */
  sweep(now = Date.now()) {
    for (const room of this.rooms.values()) {
      for (const p of [...room.players]) if (!p.connected && now - p.leftAt > RECONNECT_GRACE_MS) room.remove(p, 'n’est pas revenu(e) : retiré(e) de la partie.');
      if (!room.players.some((p) => p.connected)) {
        if (!room.emptySince) room.emptySince = now;
        if (!room.players.length || now - room.emptySince > RECONNECT_GRACE_MS) this.drop(room);
      } else room.emptySince = 0;
    }
  }
}
