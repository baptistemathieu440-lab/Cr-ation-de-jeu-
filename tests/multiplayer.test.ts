import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { io as connect, type Socket } from 'socket.io-client';
import { startServer } from '../server/index';
import type { ChatMessage, LobbyState, Snapshot } from '../src/shared/protocol';

let server: ReturnType<typeof startServer>;
const PORT = 3999;
const URL = `http://localhost:${PORT}`;
const sockets: Socket[] = [];

function client(): Promise<Socket> {
  return new Promise((res) => {
    const s = connect(URL, { transports: ['websocket'], forceNew: true, reconnection: false });
    sockets.push(s);
    s.on('connect', () => res(s));
  });
}
const call = <T = Record<string, any>>(s: Socket, ev: string, data?: unknown) => new Promise<T>((res) => s.emit(ev, data, (r: T) => res(r)));
const next = <T>(s: Socket, ev: string, pred: (v: T) => boolean = () => true, timeout = 8000) =>
  new Promise<T>((res, rej) => {
    const to = setTimeout(() => rej(new Error(`timeout ${ev}`)), timeout);
    const h = (v: T) => {
      if (pred(v)) {
        clearTimeout(to);
        s.off(ev, h);
        res(v);
      }
    };
    s.on(ev, h);
  });

beforeAll(() => {
  server = startServer(PORT, { dataFile: null, quiet: true });
});
afterAll(async () => {
  for (const s of sockets) s.disconnect();
  await server.close();
});

describe('multijoueur', () => {
  let host: Socket, guest: Socket;
  let code = '';
  let hostToken = '', guestToken = '', hostId = '', guestId = '';

  it('crée une partie et la rejoint avec le code', async () => {
    host = await client();
    const a = await call(host, 'room:create', { name: 'Léa' });
    expect(a.ok).toBe(true);
    code = a.code;
    hostToken = a.token;
    hostId = a.playerId;
    expect(code).toMatch(/^[A-Z0-9]{5}$/);
    guest = await client();
    const lobbyP = next<LobbyState>(host, 'lobby', (l) => l.players.length === 2);
    const b = await call(guest, 'room:join', { code: code.toLowerCase(), name: 'Sam' });
    expect(b.ok).toBe(true);
    guestToken = b.token;
    guestId = b.playerId;
    const lobby = await lobbyP;
    expect(lobby.players.map((p) => p.name)).toEqual(['Léa', 'Sam']);
    expect(lobby.hostId).toBe(hostId);
    const bad = await call(guest, 'room:join', { code: 'ZZZZZ', name: 'X' });
    expect(bad.ok).toBe(false);
  });

  it('relaie le chat à tous les joueurs', async () => {
    const got = next<ChatMessage>(host, 'chat', (m) => m.from === 'Sam');
    guest.emit('chat:send', 'Salut la brigade !');
    const m = await got;
    expect(m.text).toBe('Salut la brigade !');
  });

  it('seul l’hôte lance ; les deux joueurs reçoivent les mêmes instantanés', async () => {
    const refused = await call(guest, 'lobby:start');
    expect(refused.ok).toBe(false);
    host.emit('lobby:mission', 'reforme');
    await next<LobbyState>(guest, 'lobby', (l) => l.missionId === 'reforme');
    const startG = next(guest, 'game:start');
    expect((await call(host, 'lobby:start')).ok).toBe(true);
    await startG;
    // les deux clients reçoivent le même tick avec des positions identiques
    const snapsH = new Map<number, Snapshot>();
    const snapsG = new Map<number, Snapshot>();
    host.on('game:snap', (s: Snapshot) => snapsH.set(s.tick, s));
    guest.on('game:snap', (s: Snapshot) => snapsG.set(s.tick, s));
    await new Promise((r) => setTimeout(r, 1500));
    const common = [...snapsH.keys()].filter((t) => snapsG.has(t));
    expect(common.length).toBeGreaterThan(5);
    const t = common[common.length - 1];
    expect(snapsG.get(t)!.civ).toEqual(snapsH.get(t)!.civ);
    expect(snapsG.get(t)!.off).toEqual(snapsH.get(t)!.off);
    const s = snapsH.get(t)!;
    // chaque joueur possède au moins une escouade
    expect(s.squads.some((q) => q.owner === hostId)).toBe(true);
    expect(s.squads.some((q) => q.owner === guestId)).toBe(true);
    host.removeAllListeners('game:snap');
    guest.removeAllListeners('game:snap');
  });

  it('un ordre du joueur 2 est visible chez le joueur 1 ; on ne peut pas commander les unités des autres', async () => {
    const first = await next<Snapshot>(host, 'game:snap');
    const mine = first.squads.find((q) => q.owner === guestId)!;
    const other = first.squads.find((q) => q.owner === hostId)!;
    guest.emit('game:cmd', { t: 'move', squads: [mine.id, other.id], vehicles: [], x: 1000, y: 300 });
    const after = await next<Snapshot>(host, 'game:snap', (s) => s.tick > first.tick + 40);
    const m2 = after.squads.find((q) => q.id === mine.id)!;
    const o2 = after.squads.find((q) => q.id === other.id)!;
    expect(Math.hypot(m2.tx - 1000, m2.ty - 300)).toBeLessThan(15);
    expect(Math.hypot(m2.cx - mine.cx, m2.cy - mine.cy)).toBeGreaterThan(30);
    expect(o2.tx).toBe(other.tx);
    expect(o2.ty).toBe(other.ty);
  });

  it('refuse un nouvel arrivant pendant la partie', async () => {
    const late = await client();
    const r = await call(late, 'room:join', { code, name: 'Retard' });
    expect(r.ok).toBe(false);
  });

  it('reconnexion : le joueur reprend sa place et ses unités', async () => {
    guest.disconnect();
    const l = await next<LobbyState>(host, 'lobby', (x) => x.players.some((p) => p.id === guestId && !p.connected));
    expect(l.players.length).toBe(2);
    const g2 = await client();
    const r = await call(g2, 'room:rejoin', { code, token: guestToken });
    expect(r.ok).toBe(true);
    expect(r.playerId).toBe(guestId);
    expect(r.start).toBeTruthy();
    const snap = await next<Snapshot>(g2, 'game:snap');
    expect(snap.squads.some((q) => q.owner === guestId)).toBe(true);
    const bad = await call(g2, 'room:rejoin', { code, token: 'faux' });
    expect(bad.ok).toBe(false);
    guest = g2;
  });

  it('un joueur jamais revenu est retiré et ses unités passent à un autre', async () => {
    guest.disconnect();
    await next<LobbyState>(host, 'lobby', (x) => x.players.some((p) => p.id === guestId && !p.connected));
    server.manager.sweep(Date.now() + 10 * 60_000);
    const snap = await next<Snapshot>(host, 'game:snap');
    expect(snap.squads.every((q) => q.owner === hostId)).toBe(true);
    void hostToken;
  });
});
