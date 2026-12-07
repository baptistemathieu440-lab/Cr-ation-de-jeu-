import { io, type Socket } from 'socket.io-client';
import { getMap } from '../shared/map';
import { KILL_INFO, sanitizeName, type Action, type ChatMessage, type EndResult, type GameEvent, type LobbyState, type Settings, type StartInfo, type View } from '../shared/protocol';
import { sfx } from './audio';
import { gameEvents, useStore, viewListeners } from './store';

const RESUME_KEY = 'coup-de-poele-resume';

class Net {
  socket: Socket | null = null;
  private resume: { code: string; token: string } | null = null;
  private hudAt = 0;

  constructor() {
    try {
      this.resume = JSON.parse(sessionStorage.getItem(RESUME_KEY) ?? 'null');
    } catch {
      this.resume = null;
    }
  }
  get canResume() {
    return !!this.resume;
  }
  get resumeCode() {
    return this.resume?.code ?? '';
  }
  serverUrl() {
    return useStore.getState().prefs.serverUrl.trim() || (import.meta.env.VITE_SERVER_URL as string | undefined) || window.location.origin;
  }

  private connect(): Promise<Socket> {
    if (this.socket?.connected) return Promise.resolve(this.socket);
    this.socket?.close();
    return new Promise((resolve, reject) => {
      const s = io(this.serverUrl(), { reconnectionDelay: 700, reconnectionDelayMax: 3000, timeout: 10000 });
      this.socket = s;
      let first = true;
      const fail = setTimeout(() => {
        if (first) {
          s.close();
          reject(new Error('Serveur injoignable. Réessayez dans un instant (il se réveille peut-être).'));
        }
      }, 60000);
      s.on('connect', () => {
        if (first) {
          first = false;
          clearTimeout(fail);
          return resolve(s);
        }
        if (this.resume) this.rejoin().catch(() => useStore.setState({ conn: 'perdue' }));
      });
      s.on('disconnect', (reason) => {
        if (reason !== 'io client disconnect') useStore.setState({ conn: 'reconnexion' });
      });
      s.on('lobby', (l: LobbyState) => this.onLobby(l));
      s.on('chat', (m: ChatMessage) => useStore.setState({ chat: [...useStore.getState().chat, m].slice(-80) }));
      s.on('g:start', (st: StartInfo) => this.onStart(st));
      s.on('g:view', (v: View, evs: GameEvent[]) => this.onView(v, evs));
      s.on('g:end', (r: EndResult) => this.onEnd(r));
    });
  }

  private ack<T = Record<string, any>>(ev: string, data?: unknown): Promise<T> {
    return new Promise((resolve, reject) => {
      if (!this.socket) return reject(new Error('Non connecté'));
      this.socket.timeout(10000).emit(ev, data, (err: Error | null, res: T) => (err ? reject(new Error('Le serveur ne répond pas.')) : resolve(res)));
    });
  }

  private welcome(r: any) {
    if (!r.ok) throw new Error(r.error ?? 'Erreur');
    this.resume = { code: r.code, token: r.token };
    try {
      sessionStorage.setItem(RESUME_KEY, JSON.stringify(this.resume));
    } catch {
      /* rien */
    }
    useStore.setState({ myId: r.playerId, chat: r.chat, conn: 'ok', error: '' });
    this.onLobby(r.lobby);
    if (r.start) this.onStart(r.start, true);
    else useStore.setState({ screen: 'lobby', start: null, view: null });
    // applique l'apparence préférée
    const p = useStore.getState().prefs;
    if (!r.start) this.look(p.color >= 0 ? p.color : undefined, p.hat);
  }

  private onLobby(l: LobbyState) {
    useStore.setState({ lobby: l });
    const s = useStore.getState();
    if (l.phase === 'lobby' && s.screen === 'game' && !s.result) useStore.setState({ screen: 'lobby', start: null, view: null });
  }

  private onStart(st: StartInfo, resumed = false) {
    useStore.setState({ start: st, view: null, result: null, screen: 'game', task: null, reveal: !resumed, showMap: false, sabMenu: false, toasts: [] });
    if (!resumed) setTimeout(() => useStore.setState({ reveal: false }), 4200);
  }

  private onView(v: View, evs: GameEvent[]) {
    const s = useStore.getState();
    const prev = s.view;
    for (const e of evs) {
      for (const l of gameEvents) l(e);
      this.eventToast(e, prev);
    }
    if (prev && prev.phase !== v.phase) {
      if (v.phase === 'eject') sfx('eject');
      useStore.setState({ task: null, sabMenu: false, showMap: false });
    }
    for (const l of viewListeners) l(v);
    const now = performance.now();
    if (now - this.hudAt > 120 || !prev || prev.phase !== v.phase || v.phase !== 'play') {
      this.hudAt = now;
      useStore.setState({ view: v });
    }
  }

  private name(id: string) {
    return useStore.getState().start?.players.find((p) => p.id === id)?.name ?? '?';
  }
  private eventToast(e: GameEvent, _prev: View | null) {
    const st = useStore.getState();
    switch (e.k) {
      case 'kill':
        sfx('splat');
        if (e.victim !== st.myId) st.toast(`${KILL_INFO[e.style].icon} SPLAT ! ${this.name(e.victim)} vient de se faire ${KILL_INFO[e.style].verb} sous vos yeux !`);
        break;
      case 'blocked':
        sfx('bonk');
        break;
      case 'meeting':
        sfx(e.body ? 'alarm' : 'bell');
        break;
      case 'sabotage':
        sfx('alarm');
        st.toast(e.kind === 'lumiere' ? '💡 Les lumières sont coupées ! Réparez au Compteur électrique.' : '🔥 La friteuse prend feu ! Éteignez-la aux DEUX endroits (Fours + Plonge) !');
        break;
      case 'fixed':
        sfx('ok');
        st.toast(e.kind === 'lumiere' ? '💡 Lumière rétablie !' : '🧯 Incendie maîtrisé !');
        break;
      case 'info':
        st.toast(e.text);
        break;
      case 'task':
        sfx('ok');
        st.toast(`✅ ${getMap(st.start?.mapId ?? 'chateau').stations[e.station].name} : fait !`);
        break;
    }
  }

  private onEnd(r: EndResult) {
    const s = useStore.getState();
    const me = r.players.find((p) => p.id === s.myId);
    sfx(me && me.role === r.winner ? 'win' : 'lose');
    useStore.setState({ result: r, task: null, sabMenu: false, showMap: false });
  }

  async createRoom() {
    await this.connect();
    this.welcome(await this.ack('room:create', { name: this.myName() }));
  }
  async joinRoom(code: string) {
    await this.connect();
    this.welcome(await this.ack('room:join', { code, name: this.myName() }));
  }
  async rejoin() {
    if (!this.resume) throw new Error('Aucune partie à reprendre.');
    await this.connect();
    try {
      this.welcome(await this.ack('room:rejoin', this.resume));
    } catch (e) {
      this.forget();
      throw e;
    }
  }
  private forget() {
    this.resume = null;
    try {
      sessionStorage.removeItem(RESUME_KEY);
    } catch {
      /* rien */
    }
  }
  myName() {
    return sanitizeName(useStore.getState().prefs.name);
  }
  look(color?: number, hat?: string) {
    this.socket?.emit('lobby:look', { color, hat });
  }
  settings(s: Partial<Settings>) {
    this.socket?.emit('lobby:settings', s);
  }
  async start() {
    const r = await this.ack<{ ok: boolean; error?: string }>('lobby:start');
    if (!r.ok) throw new Error(r.error);
  }
  move(x: number, y: number, f: number) {
    this.socket?.volatile.emit('g:move', [Math.round(x * 10) / 10, Math.round(y * 10) / 10, f]);
  }
  act(a: Action) {
    this.socket?.emit('g:act', a);
  }
  async chat(text: string) {
    const r = await this.ack<{ ok: boolean; error?: string }>('chat:send', text).catch(() => ({ ok: false, error: 'Message non envoyé.' }));
    if (!r.ok && r.error) useStore.getState().toast(r.error);
  }
  backToLobby() {
    useStore.setState({ result: null, start: null, view: null, screen: useStore.getState().lobby ? 'lobby' : 'menu' });
  }
  leave() {
    if (this.socket) {
      this.socket.emit('room:leave');
      this.socket.close();
      this.socket = null;
    }
    this.forget();
    useStore.setState({ lobby: null, start: null, view: null, result: null, chat: [], screen: 'menu', conn: 'ok' });
  }
}

export const net = new Net();
