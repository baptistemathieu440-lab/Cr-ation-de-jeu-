import { io, type Socket } from 'socket.io-client';
import type { ChatMessage, Command, GameResult, LobbyState, Snapshot, StartInfo } from '../shared/protocol';
import { sanitizeName } from '../shared/protocol';
import { randomSeed } from '../shared/rng';
import { DT, GameSim } from '../shared/sim';
import { sfx } from './audio';
import { applyResult } from './progress';
import { useStore } from './store';

/**
 * Connexion de jeu : multijoueur (Socket.IO, serveur autoritaire) ou solo (simulation locale dans le navigateur).
 * Le reste du client ne voit que des instantanés (Snapshot) et envoie des ordres (Command).
 */
type SnapListener = (s: Snapshot) => void;
const RESUME_KEY = 'crisis-command-resume';

class Session {
  socket: Socket | null = null;
  private solo: { sim: GameSim; timer: number; acc: number; last: number } | null = null;
  private listeners = new Set<SnapListener>();
  private hudAt = 0;
  private resume: { code: string; token: string } | null = null;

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

  onSnap(fn: SnapListener) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emitSnap(s: Snapshot) {
    const st = useStore.getState();
    for (const f of s.fx) {
      if (f.k === 'toast') {
        st.toast(f.text, f.level);
        sfx('toast');
      } else if (f.k === 'sfx') sfx(f.name);
    }
    for (const l of this.listeners) l(s);
    const now = performance.now();
    if (now - this.hudAt > 200) {
      this.hudAt = now;
      useStore.setState({ hud: s });
    }
  }

  serverUrl() {
    const s = useStore.getState().settings.serverUrl.trim();
    return s || (import.meta.env.VITE_SERVER_URL as string | undefined) || window.location.origin;
  }

  // ─────────────────────────────── Multijoueur
  private connect(): Promise<Socket> {
    if (this.socket?.connected) return Promise.resolve(this.socket);
    this.socket?.close();
    return new Promise((resolve, reject) => {
      const s = io(this.serverUrl(), { reconnectionDelay: 800, reconnectionDelayMax: 4000, timeout: 8000 });
      this.socket = s;
      let first = true;
      const fail = setTimeout(() => {
        if (first) {
          s.close();
          reject(new Error('Serveur multijoueur injoignable. Vérifiez l’adresse du serveur dans les paramètres.'));
        }
      }, 9000);
      s.on('connect', () => {
        if (first) {
          first = false;
          clearTimeout(fail);
          resolve(s);
          return;
        }
        // reconnexion automatique après une coupure
        if (this.resume) this.rejoin().catch(() => useStore.setState({ conn: 'perdue' }));
        else useStore.setState({ conn: 'ok' });
      });
      s.on('disconnect', (reason) => {
        if (reason === 'io client disconnect') return;
        if (useStore.getState().mode === 'multi') useStore.setState({ conn: 'reconnexion' });
      });
      s.on('lobby', (l: LobbyState) => useStore.setState({ lobby: l }));
      s.on('chat', (m: ChatMessage) => useStore.setState({ chat: [...useStore.getState().chat, m].slice(-80) }));
      s.on('game:start', (st: StartInfo) => this.enterGame(st));
      s.on('game:snap', (snap: Snapshot) => this.emitSnap(snap));
      s.on('game:end', (r: GameResult) => this.onResult(r));
    });
  }

  private ack<T = Record<string, unknown>>(ev: string, data?: unknown): Promise<T> {
    return new Promise((resolve, reject) => {
      if (!this.socket) return reject(new Error('Non connecté'));
      this.socket.timeout(8000).emit(ev, data, (err: Error | null, res: T) => (err ? reject(new Error('Le serveur ne répond pas.')) : resolve(res)));
    });
  }

  private welcome(r: { ok: boolean; error?: string; code: string; token: string; playerId: string; lobby: LobbyState; chat: ChatMessage[]; start: StartInfo | null; result: GameResult | null }) {
    if (!r.ok) throw new Error(r.error ?? 'Erreur');
    this.resume = { code: r.code, token: r.token };
    try {
      sessionStorage.setItem(RESUME_KEY, JSON.stringify(this.resume));
    } catch {
      /* rien */
    }
    useStore.setState({ myId: r.playerId, mode: 'multi', lobby: r.lobby, chat: r.chat, conn: 'ok', error: '' });
    if (r.start) this.enterGame(r.start);
    else if (r.result) useStore.setState({ result: r.result, screen: 'game' });
    else useStore.setState({ screen: 'lobby' });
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
      this.forgetResume();
      throw e;
    }
  }

  private forgetResume() {
    this.resume = null;
    try {
      sessionStorage.removeItem(RESUME_KEY);
    } catch {
      /* rien */
    }
  }

  myName() {
    return sanitizeName(useStore.getState().settings.name);
  }

  setMission(id: string) {
    this.socket?.emit('lobby:mission', id);
  }
  async startMulti() {
    const r = await this.ack<{ ok: boolean; error?: string }>('lobby:start');
    if (!r.ok) throw new Error(r.error);
  }
  backToLobby() {
    this.socket?.emit('lobby:back');
    useStore.setState({ result: null, reward: null, screen: 'lobby', hud: null });
  }
  chat(text: string) {
    this.socket?.emit('chat:send', text);
  }

  // ─────────────────────────────── Solo
  startSolo(missionId: string) {
    this.stopSolo();
    const me = { id: 'moi', name: this.myName(), color: '#ffd23f' };
    const seed = randomSeed();
    const sim = new GameSim(missionId, [me], seed, true);
    useStore.setState({ myId: me.id, mode: 'solo', lobby: null, chat: [], soloPaused: false, soloSpeed: 1 });
    this.enterGame({ missionId, seed, solo: true, players: [{ ...me, connected: true, host: true }] });
    const st = { sim, timer: 0, acc: 0, last: performance.now() };
    this.solo = st;
    const loop = () => {
      const now = performance.now();
      const dt = Math.min(0.25, (now - st.last) / 1000);
      st.last = now;
      const s = useStore.getState();
      if (!s.soloPaused) st.acc += dt * s.soloSpeed;
      let n = 0;
      while (st.acc >= DT && n < 8) {
        sim.step();
        st.acc -= DT;
        n++;
        if (sim.ended) break;
      }
      if (n > 0 || s.soloPaused) this.emitSnap(sim.snapshot(s.soloPaused));
      if (sim.ended && sim.result) {
        this.stopSolo();
        this.onResult(sim.result);
        void this.submitSolo(sim.result);
        return;
      }
    };
    st.timer = window.setInterval(loop, DT * 1000);
  }

  private stopSolo() {
    if (this.solo) clearInterval(this.solo.timer);
    this.solo = null;
  }

  private async submitSolo(r: GameResult) {
    try {
      await fetch(new URL('/api/score', this.serverUrl()).toString(), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ missionId: r.missionId, score: r.score, stars: r.stars, name: this.myName() }),
      });
    } catch {
      /* hors ligne : classement local uniquement */
    }
  }

  // ─────────────────────────────── Commun
  private enterGame(st: StartInfo) {
    useStore.setState({ start: st, screen: 'game', result: null, reward: null, hud: null, selSquads: [], selVehicles: [], arrestMode: false, toasts: [] });
  }

  private onResult(r: GameResult) {
    const s = useStore.getState();
    const p = structuredClone(s.progress);
    const reward = applyResult(p, r, s.myId, this.myName());
    s.setProgress(p);
    useStore.setState({ result: r, reward });
    sfx(r.success ? 'victoire' : 'defaite');
  }

  send(cmd: Command) {
    if (this.solo) this.solo.sim.command('moi', cmd);
    else this.socket?.emit('game:cmd', cmd);
  }

  leave() {
    this.stopSolo();
    if (this.socket) {
      this.socket.emit('room:leave');
      this.socket.close();
      this.socket = null;
    }
    this.forgetResume();
    useStore.setState({ mode: null, lobby: null, start: null, hud: null, result: null, chat: [], screen: 'menu', conn: 'ok' });
  }

  async fetchLeaderboard() {
    const res = await fetch(new URL('/api/leaderboard', this.serverUrl()).toString());
    if (!res.ok) throw new Error('indisponible');
    return res.json();
  }
}

export const session = new Session();
