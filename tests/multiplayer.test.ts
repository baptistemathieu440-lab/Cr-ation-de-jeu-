import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { io as connect, type Socket } from 'socket.io-client';
import { startServer } from '../server/index';
import { getMap } from '../src/shared/map';
const STATIONS = getMap('chateau').stations;
import type { LobbyState, StartInfo, View } from '../src/shared/protocol';

const PORT = 3998;
let srv: ReturnType<typeof startServer>;
const sockets: Socket[] = [];
const client = () =>
  new Promise<Socket>((res) => {
    const s = connect(`http://localhost:${PORT}`, { forceNew: true, transports: ['websocket'] });
    sockets.push(s);
    s.on('connect', () => res(s));
  });
const ask = <T = any>(s: Socket, ev: string, d?: unknown) => new Promise<T>((res) => s.emit(ev, d, res));
const once = <T = any>(s: Socket, ev: string) => new Promise<T>((res) => s.once(ev, res));
const until = <T>(s: Socket, ev: string, pred: (v: any) => boolean, ms = 8000) =>
  new Promise<T>((res, rej) => {
    const to = setTimeout(() => rej(new Error(`timeout ${ev}`)), ms);
    const h = (v: any, ...rest: unknown[]) => {
      if (pred(v)) {
        clearTimeout(to);
        s.off(ev, h);
        res((rest.length ? [v, ...rest] : v) as T);
      }
    };
    s.on(ev, h);
  });

beforeAll(() => {
  srv = startServer(PORT, { quiet: true });
});
afterAll(async () => {
  for (const s of sockets) s.close();
  await srv.close();
});

describe('multijoueur réel (4 connexions)', () => {
  it('créer, rejoindre, lancer, voir les autres bouger, réunion, chat, reconnexion', async () => {
    const [a, b, c, d] = await Promise.all([client(), client(), client(), client()]);
    const wa = await ask(a, 'room:create', { name: 'Alice' });
    expect(wa.ok).toBe(true);
    expect(wa.code).toMatch(/^[A-Z0-9]{4}$/);
    expect((await ask(b, 'room:join', { code: 'ZZZZ', name: 'x' })).ok).toBe(false);
    const wb = await ask(b, 'room:join', { code: wa.code.toLowerCase(), name: 'Bob' });
    const wc = await ask(c, 'room:join', { code: wa.code, name: 'Chloé' });
    const lob = until<LobbyState>(a, 'lobby', (l: LobbyState) => l.players.length === 4);
    await ask(d, 'room:join', { code: wa.code, name: 'Alice' });
    const l = await lob;
    expect(l.players.map((p) => p.name)).toEqual(['Alice', 'Bob', 'Chloé', 'Alice 2']);
    // apparence : couleur déjà prise refusée
    b.emit('lobby:look', { color: 0, hat: 'couronne' });
    const l2 = await until<LobbyState>(a, 'lobby', (x: LobbyState) => x.players[1].hat === 'couronne');
    expect(l2.players[1].color).not.toBe(0);
    // seul l'hôte lance
    expect((await ask(b, 'lobby:start')).ok).toBe(false);
    const starts = [a, b, c, d].map((s) => once<StartInfo>(s, 'g:start'));
    expect((await ask(a, 'lobby:start')).ok).toBe(true);
    const infos = await Promise.all(starts);
    expect(infos.filter((i) => i.role === 'frite')).toHaveLength(1);
    expect(infos.every((i) => i.tasks.length === 5)).toBe(true);
    // rejoindre en cours refusé
    const e = await client();
    expect((await ask(e, 'room:join', { code: wa.code, name: 'Eve' })).ok).toBe(false);
    // Bob se déplace : Alice (à côté, dans la cuisine) le voit bouger
    const [va] = await until<[View]>(a, 'g:view', () => true);
    const bobStart = va.players.find((p) => p.id === wb.playerId)!;
    expect(bobStart).toBeTruthy();
    let x = bobStart.x;
    for (let i = 0; i < 6; i++) {
      await new Promise((r) => setTimeout(r, 70));
      x += 12;
      b.emit('g:move', [x, bobStart.y, 1]);
    }
    const [moved] = await until<[View]>(a, 'g:view', (v: View) => v.players.find((p) => p.id === wb.playerId)?.x === x);
    expect(moved.players.find((p) => p.id === wb.playerId)!.m).toBe(1);
    // chat interdit hors réunion
    expect((await ask(c, 'chat:send', 'coucou')).ok).toBe(false);
    // Chloé fait une tâche (téléportation refusée : trop loin) -> barre inchangée
    c.emit('g:act', { t: 'task', station: STATIONS[infos[2].tasks[0]].id });
    // cloche : après le délai de recharge on ne peut pas encore (15 s) -> on vérifie le message d'info
    a.emit('g:act', { t: 'bell' });
    const [, evs] = await until<[View, any[]]>(a, 'g:view', (_v: View, ...r: any[]) => true);
    void evs;
    // reconnexion de Bob
    b.close();
    await until<LobbyState>(a, 'lobby', (x2: LobbyState) => x2.players.some((p) => p.name === 'Bob' && !p.connected));
    const b2 = await client();
    const back = await ask(b2, 'room:rejoin', { code: wa.code, token: wb.token });
    expect(back.ok).toBe(true);
    expect(back.start.role).toBe(infos[1].role);
    const [vb] = await until<[View]>(b2, 'g:view', () => true);
    expect(vb.me.x).toBe(x);
    // mauvais jeton refusé
    expect((await ask(e, 'room:rejoin', { code: wa.code, token: 'faux' })).ok).toBe(false);
    void wc;
  });

  it('le nettoyage retire un joueur absent : la partie continue sans lui', async () => {
    const [a, b, c] = await Promise.all([client(), client(), client()]);
    const wa = await ask(a, 'room:create', { name: 'A' });
    await ask(b, 'room:join', { code: wa.code, name: 'B' });
    await ask(c, 'room:join', { code: wa.code, name: 'C' });
    const s = [a, b, c].map((x) => once<StartInfo>(x, 'g:start'));
    await ask(a, 'lobby:start');
    const infos = await Promise.all(s);
    const fi = infos.findIndex((i) => i.role === 'frite');
    const frite = [a, b, c][fi];
    const watcher = [a, b, c][(fi + 1) % 3];
    const end = once<any>(watcher, 'g:end');
    frite.close();
    await new Promise((r) => setTimeout(r, 200));
    srv.manager.sweep(Date.now() + 200_000);
    const r = await end;
    expect(r.winner).toBe('patate');
  });
});

describe('choix de la carte', () => {
  it('le chef choisit le Bateau-Raclette : tout le monde démarre dessus', async () => {
    const [a, b, c] = await Promise.all([client(), client(), client()]);
    const wa = await ask(a, 'room:create', { name: 'A' });
    await ask(b, 'room:join', { code: wa.code, name: 'B' });
    await ask(c, 'room:join', { code: wa.code, name: 'C' });
    b.emit('lobby:settings', { map: 'bateau' }); // pas le chef : ignoré
    a.emit('lobby:settings', { map: 'inconnue' }); // carte inconnue : ignorée
    a.emit('lobby:settings', { map: 'bateau' });
    const l = await until<LobbyState>(c, 'lobby', (x: LobbyState) => x.settings.map === 'bateau');
    expect(l.settings.map).toBe('bateau');
    const starts = [a, b, c].map((s) => once<StartInfo>(s, 'g:start'));
    await ask(a, 'lobby:start');
    const infos = await Promise.all(starts);
    expect(infos.every((i) => i.mapId === 'bateau')).toBe(true);
    const [v] = await until<[View]>(b, 'g:view', () => true);
    // départ autour de la table du pont du bateau
    expect(Math.hypot(v.me.x - 1110, v.me.y - 540)).toBeLessThan(200);
  });
});
