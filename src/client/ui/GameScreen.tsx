import { useEffect, useRef, useState } from 'react';
import { COLORS, KILL_INFO, POWER_INFO } from '../../shared/protocol';
import { sfx } from '../audio';
import { PhaserGame } from '../game/PhaserGame';
import { doUse, killAction, powerAction } from '../game/Scene';
import { net } from '../net';
import { curMap, input, useStore } from '../store';
import { Avatar, Chat } from './common';
import { TaskModal } from './TaskGames';

export function GameScreen() {
  const view = useStore((s) => s.view);
  const result = useStore((s) => s.result);
  const reveal = useStore((s) => s.reveal);
  return (
    <div className="game">
      <PhaserGame />
      {view?.phase === 'play' && !result && (
        <>
          <TopHud />
          <Actions />
          <Joystick />
          <MiniMap />
          <SabMenu />
        </>
      )}
      <Toasts />
      <TaskModal />
      {view?.phase === 'meeting' && !result && <Meeting />}
      {view?.phase === 'eject' && !result && <Eject />}
      {reveal && <RoleReveal />}
      {result && <EndScreen />}
      <ConnOverlay />
    </div>
  );
}

const pname = (id: string) => useStore.getState().start?.players.find((p) => p.id === id);

function TopHud() {
  const view = useStore((s) => s.view)!;
  const start = useStore((s) => s.start)!;
  const [open, setOpen] = useState(() => window.innerHeight > 560);
  const frite = start.role === 'frite';
  return (
    <>
      <div className="hud-left">
        <div className={`role-chip ${frite ? 'frite' : ''}`} onClick={() => setOpen(!open)}>
          {!view.me.alive ? '👻 Fantôme' : frite ? '🍟 Frite Masquée' : start.training ? '🥔 Entraînement' : '🥔 Patate'}
          {start.power && view.me.alive && <span className="pw">{POWER_INFO[start.power].icon}</span>}
          <span className="caret">{open ? '▾' : '▸'}</span>
        </div>
        {open && (
          <div className="tasks" data-testid="tasks">
            {frite ? (
              <p className="small">
                Élimine les patates sans te faire voir.
                {start.mates.length > 0 && <> Complice : <b>{start.mates.map((m) => pname(m)?.name).join(', ')}</b> (nom en rouge).</>}
                <br />
                <i>Fausses tâches pour faire semblant :</i>
              </p>
            ) : !view.me.alive ? (
              <p className="small">Tu es un fantôme : finis tes tâches pour aider ton équipe ! Tu peux traverser les murs.</p>
            ) : null}
            {start.tasks.map((id) => (
              <div key={id} className={`task-line ${view.me.done.includes(id) ? 'done' : ''}`}>
                {view.me.done.includes(id) ? '✅' : '⬜'} {curMap().stations[id].name}
              </div>
            ))}
          </div>
        )}
      </div>
      <div className="hud-top">
        <div className="taskbar" title="Préparation du banquet">
          <span>🍽️ Banquet</span>
          <div className="tb">
            <div style={{ width: `${view.bar * 100}%` }} />
          </div>
        </div>
        {view.lights && <div className="alert">💡 Lumières coupées ! → ⚡ Compteur électrique</div>}
        {view.fire > 0 && (
          <div className="alert fire" data-testid="fire">
            🔥 INCENDIE {view.fire}s ! Éteindre : {curMap().fixPoints.filter((f) => f.kind === 'feu').map((f) => `${view.fixed.includes(f.id) ? '✅' : '🧯'} ${f.name}`).join(' · ')}
          </div>
        )}
      </div>
    </>
  );
}

function Actions() {
  const near = useStore((s) => s.near);
  const view = useStore((s) => s.view)!;
  const start = useStore((s) => s.start)!;
  const frite = start.role === 'frite' && view.me.alive;
  const me = view.me;
  const power = start.power && view.me.alive ? POWER_INFO[start.power] : null;
  const powerReady = start.power === 'flair' ? !me.powerUsed : start.power === 'bouclier' ? me.shield : me.powerCd <= 0;
  return (
    <div className="actions">
      {power && start.power !== 'bouclier' && (
        <button className={`act power ${powerReady && (start.power !== 'flair' || near.sniff) ? '' : 'off'}`} onPointerDown={() => powerAction(near)} data-testid="power">
          <span className="i">{power.icon}</span>
          <span>{me.powerOn > 0 ? `${me.powerOn}s` : start.power === 'flair' ? (me.powerUsed ? 'Utilisé' : 'Renifler') : me.powerCd > 0 ? `${me.powerCd}s` : power.name.split(' ')[0]}</span>
          <kbd>C</kbd>
        </button>
      )}
      {power && start.power === 'bouclier' && (
        <div className={`act power passive ${me.shield ? '' : 'off'}`}>
          <span className="i">🛡️</span>
          <span>{me.shield ? 'Protégé' : 'Brisé'}</span>
        </div>
      )}
      {frite && (
        <button className={`act sab ${me.sabCd > 0 || view.lights || view.fire > 0 ? 'off' : ''}`} onPointerDown={() => useStore.setState({ sabMenu: !useStore.getState().sabMenu })}>
          <span className="i">💥</span>
          <span>{me.sabCd > 0 ? `${me.sabCd}s` : 'Saboter'}</span>
          <kbd>X</kbd>
        </button>
      )}
      {frite && (
        <button className={`act kill ${near.kill && me.killCd <= 0 ? '' : 'off'}`} onPointerDown={() => near.kill && me.killCd <= 0 && killAction(near.kill)} data-testid="kill">
          <span className="i">🍳</span>
          <span>{me.killCd > 0 ? `${me.killCd}s` : 'Poêle !'}</span>
          <kbd>F</kbd>
        </button>
      )}
      <button className={`act report ${near.report ? '' : 'off'}`} onPointerDown={() => near.report && net.act({ t: 'report', body: near.report })} data-testid="report">
        <span className="i">📣</span>
        <span>Signaler</span>
        <kbd>R</kbd>
      </button>
      <button className={`act use ${near.use ? '' : 'off'}`} onPointerDown={() => doUse(near)} data-testid="use">
        <span className="i">{near.use?.kind === 'bell' ? '🔔' : near.use?.kind === 'vent' ? '🚪' : near.use?.kind === 'fix' ? '🧯' : '✋'}</span>
        <span>{near.use ? (near.use.kind === 'task' ? 'Tâche' : near.use.kind === 'bell' ? `Cloche (${me.bells})` : near.use.kind === 'vent' ? 'Placard' : near.use.label) : 'Utiliser'}</span>
        <kbd>E</kbd>
      </button>
      <button className="act map" onPointerDown={() => useStore.setState({ showMap: !useStore.getState().showMap })}>
        <span className="i">🗺️</span>
        <span>Carte</span>
        <kbd>Tab</kbd>
      </button>
    </div>
  );
}

function SabMenu() {
  const open = useStore((s) => s.sabMenu);
  const view = useStore((s) => s.view)!;
  if (!open) return null;
  const blocked = view.me.sabCd > 0 || view.lights || view.fire > 0;
  const go = (kind: 'lumiere' | 'feu') => {
    net.act({ t: 'sabotage', kind });
    useStore.setState({ sabMenu: false });
  };
  return (
    <div className="sabmenu">
      <b>Sabotage</b>
      <button className="btn" disabled={blocked} onClick={() => go('lumiere')}>
        💡 Couper les lumières
      </button>
      <button className="btn red" disabled={blocked} onClick={() => go('feu')}>
        🔥 Mettre le feu à la friteuse
      </button>
      {blocked && <small>Pas encore disponible ({view.me.sabCd}s)</small>}
    </div>
  );
}

function Joystick() {
  const [touch, setTouch] = useState(false);
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const base = useRef<HTMLDivElement>(null);
  const pid = useRef<number | null>(null);
  useEffect(() => {
    const t = () => setTouch(true);
    window.addEventListener('touchstart', t, { once: true });
    if (matchMedia('(pointer: coarse)').matches) setTouch(true);
    return () => {
      window.removeEventListener('touchstart', t);
      input.jx = 0;
      input.jy = 0;
    };
  }, []);
  if (!touch) return null;
  const R = 55;
  const moveTo = (cx: number, cy: number) => {
    const r = base.current!.getBoundingClientRect();
    let dx = cx - (r.left + r.width / 2), dy = cy - (r.top + r.height / 2);
    const l = Math.hypot(dx, dy);
    if (l > R) {
      dx = (dx / l) * R;
      dy = (dy / l) * R;
    }
    setKnob({ x: dx, y: dy });
    input.jx = dx / R;
    input.jy = dy / R;
  };
  const end = () => {
    pid.current = null;
    setKnob({ x: 0, y: 0 });
    input.jx = 0;
    input.jy = 0;
  };
  return (
    <div
      className="joy"
      ref={base}
      onPointerDown={(e) => {
        pid.current = e.pointerId;
        (e.target as HTMLElement).setPointerCapture(e.pointerId);
        moveTo(e.clientX, e.clientY);
      }}
      onPointerMove={(e) => pid.current === e.pointerId && moveTo(e.clientX, e.clientY)}
      onPointerUp={end}
      onPointerCancel={end}
    >
      <div className="joy-knob" style={{ transform: `translate(${knob.x}px, ${knob.y}px)` }} />
    </div>
  );
}

function MiniMap() {
  const show = useStore((s) => s.showMap);
  const view = useStore((s) => s.view)!;
  const start = useStore((s) => s.start)!;
  if (!show) return null;
  const me = view.players.find((p) => p.id === useStore.getState().myId);
  return (
    <div className="minimap-wrap" onPointerDown={() => useStore.setState({ showMap: false })}>
      <svg className="minimap" viewBox={`-20 -20 ${curMap().w + 40} ${curMap().h + 40}`}>
        {[...curMap().rooms, ...curMap().corridors].map((r, i) => (
          <rect key={i} x={r.x} y={r.y} width={r.w} height={r.h} rx={8} fill="#e9dcc6" stroke="#5a3a82" strokeWidth={10} />
        ))}
        {[...curMap().rooms, ...curMap().corridors].map((r, i) => (
          <rect key={`f${i}`} x={r.x} y={r.y} width={r.w} height={r.h} rx={8} fill="#e9dcc6" />
        ))}
        {curMap().rooms.map((r) => (
          <text key={r.id} x={r.x + r.w / 2} y={r.y + r.h / 2} textAnchor="middle" fontSize={34} fontWeight={700} fill="#5a3a82">
            {r.name}
          </text>
        ))}
        {start.tasks
          .filter((id) => !view.me.done.includes(id))
          .map((id) => (
            <circle key={id} cx={curMap().stations[id].x} cy={curMap().stations[id].y} r={22} fill="#ffd60a" stroke="#3b2458" strokeWidth={6} />
          ))}
        {(view.lights || view.fire > 0) &&
          curMap().fixPoints.filter((f) => (f.kind === 'lumiere' ? view.lights : view.fire > 0 && !view.fixed.includes(f.id))).map((f) => (
            <circle key={f.id} cx={f.x} cy={f.y} r={30} fill="#ff3b3b" className="blink" />
          ))}
        {me && <circle cx={me.x} cy={me.y} r={26} fill={COLORS[pname(me.id)!.color].hex} stroke="#fff" strokeWidth={8} />}
      </svg>
      <p>🟡 tes tâches · ⚪ toi · touche pour fermer</p>
    </div>
  );
}

function Toasts() {
  const toasts = useStore((s) => s.toasts);
  const [, force] = useState(0);
  useEffect(() => {
    const t = setInterval(() => force((x) => x + 1), 1000);
    return () => clearInterval(t);
  }, []);
  const now = Date.now();
  return (
    <div className="toasts">
      {toasts
        .filter((t) => now - t.at < 5500)
        .map((t) => (
          <div key={t.id} className="toast">
            {t.text}
          </div>
        ))}
    </div>
  );
}

function RoleReveal() {
  const start = useStore((s) => s.start)!;
  const myId = useStore((s) => s.myId);
  const me = start.players.find((p) => p.id === myId)!;
  const frite = start.role === 'frite';
  return (
    <div className={`overlay reveal ${frite ? 'frite' : ''}`} onPointerDown={() => useStore.setState({ reveal: false })} data-testid="reveal">
      <div className="reveal-box">
        <p>Tu es…</p>
        <h1>{start.training ? 'EN ENTRAÎNEMENT' : frite ? 'UNE FRITE MASQUÉE' : 'UNE PATATE'}</h1>
        <div className="reveal-crew">
          <Avatar color={me.color} hat={me.hat} size={140} />
          {frite &&
            start.mates.map((m) => {
              const p = pname(m)!;
              return <Avatar key={m} color={p.color} hat={p.hat} size={110} />;
            })}
        </div>
        <p className="reveal-goal">
          {start.training
            ? 'Fais tes tâches pour apprendre la carte.'
            : frite
              ? `Élimine les patates sans te faire démasquer. ${start.mates.length ? `Ta complice : ${start.mates.map((m) => pname(m)?.name).join(', ')}` : ''}`
              : `Fais tes tâches et démasque les Frites ! Ton pouvoir : ${start.power ? `${POWER_INFO[start.power].icon} ${POWER_INFO[start.power].name}` : '—'}`}
        </p>
      </div>
    </div>
  );
}

function Meeting() {
  const view = useStore((s) => s.view)!;
  const start = useStore((s) => s.start)!;
  const myId = useStore((s) => s.myId);
  const [pick, setPick] = useState<string | null>(null);
  const m = view.meeting!;
  const caller = pname(m.caller);
  const body = m.body ? pname(m.body) : null;
  const canVote = m.stage === 'vote' && view.me.alive && !m.myVote;
  const vote = (target: string) => {
    net.act({ t: 'vote', target });
    sfx('vote');
    setPick(null);
  };
  return (
    <div className="overlay meeting" data-testid="meeting">
      <div className="meeting-box">
        <header>
          <h2>{body ? `🚨 ${caller?.name} a retrouvé ${body.name} !` : `🔔 ${caller?.name} sonne la cloche !`}</h2>
          <div className={`timer ${m.stage}`}>
            {m.stage === 'discussion' ? `Discussion : ${m.left}s` : `Vote : ${m.left}s`}
          </div>
        </header>
        <div className="meeting-main">
          <div className="votes">
            {start.players.map((p) => {
              const dead = !view.alive.includes(p.id);
              const voted = m.voted.includes(p.id);
              const sel = pick === p.id;
              return (
                <button
                  key={p.id}
                  className={`vote-card ${dead ? 'dead' : ''} ${sel ? 'sel' : ''} ${m.myVote === p.id ? 'mine' : ''}`}
                  disabled={!canVote || dead}
                  onClick={() => setPick(sel ? null : p.id)}
                  data-testid={`vote-${p.name}`}
                >
                  <Avatar color={p.color} hat={p.hat} size={52} ghost={dead} />
                  <span className="pname">
                    {p.name}
                    {p.id === myId && ' (toi)'}
                  </span>
                  {dead && <span className="x">💀</span>}
                  {voted && !dead && <span className="pill">a voté ✓</span>}
                  {sel && (
                    <span
                      className="confirm"
                      onClick={(e) => {
                        e.stopPropagation();
                        vote(p.id);
                      }}
                    >
                      ✔ Voter
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          <div className="meeting-chat">
            <Chat disabled={!view.me.alive && false} placeholder={view.me.alive ? 'Qui est suspect ?' : 'Les fantômes parlent entre eux…'} />
          </div>
        </div>
        <footer>
          {m.stage === 'discussion' ? (
            <p>Discutez ! Le vote commence dans {m.left}s.</p>
          ) : view.me.alive ? (
            m.myVote ? (
              <p>✔ Vote enregistré {m.myVote === 'skip' ? '(passer)' : `contre ${pname(m.myVote)?.name}`}. On attend les autres…</p>
            ) : (
              <button className="btn" onClick={() => vote('skip')} data-testid="skip">
                🤷 Passer (ne pas voter)
              </button>
            )
          ) : (
            <p>👻 Les fantômes ne votent pas.</p>
          )}
        </footer>
      </div>
    </div>
  );
}

function Eject() {
  const e = useStore((s) => s.view)!.eject!;
  const p = e.id ? pname(e.id) : null;
  return (
    <div className="overlay eject" data-testid="eject">
      <div className="stars" />
      {p && (
        <div className="flying">
          <Avatar color={p.color} hat={p.hat} size={120} />
        </div>
      )}
      <h2 className="eject-text">{e.text}</h2>
    </div>
  );
}

function EndScreen() {
  const r = useStore((s) => s.result)!;
  const myId = useStore((s) => s.myId);
  const me = r.players.find((p) => p.id === myId);
  const won = me && me.role === r.winner;
  const sorted = [...r.players].sort((a, b) => b.score - a.score);
  return (
    <div className={`overlay end ${r.winner}`} data-testid="end">
      <div className="end-box">
        <h1>{r.training ? 'Entraînement terminé !' : r.winner === 'patate' ? '🥔 LES PATATES GAGNENT !' : '🍟 LES FRITES MASQUÉES GAGNENT !'}</h1>
        {!r.training && <h3 className={won ? 'win' : 'lose'}>{won ? 'Victoire ! 🎉' : 'Défaite… 😵'}</h3>}
        <p>{r.reason}</p>
        <div className="end-list">
          {sorted.map((p, i) => (
            <div key={p.id} className={`end-row ${p.role} ${p.id === myId ? 'me' : ''}`}>
              <span className="rank">{['🥇', '🥈', '🥉'][i] ?? i + 1}</span>
              <Avatar color={p.color} hat={p.hat} size={44} ghost={!p.alive} />
              <span className="pname">{p.name}</span>
              <span className="role">{p.role === 'frite' ? '🍟 Frite' : '🥔 Patate'}</span>
              <span className="muted small">{p.role === 'frite' ? `${p.kills} ${KILL_INFO.poele.icon}` : `${p.tasks} ✅`}</span>
              <b>{p.score} pts</b>
            </div>
          ))}
        </div>
        <div className="row">
          <button className="btn big yellow" onClick={() => net.backToLobby()} data-testid="again">
            🔁 Rejouer (salon)
          </button>
          <button className="btn big ghost" onClick={() => net.leave()}>
            🏠 Menu
          </button>
        </div>
      </div>
    </div>
  );
}

function ConnOverlay() {
  const conn = useStore((s) => s.conn);
  if (conn === 'ok') return null;
  return (
    <div className="overlay">
      <div className="card center">
        {conn === 'reconnexion' ? (
          <>
            <h2>📡 Connexion perdue…</h2>
            <p>Reconnexion automatique. Ta patate t’attend (90 s) !</p>
          </>
        ) : (
          <>
            <h2>😢 Impossible de revenir</h2>
            <p>La partie n’existe plus.</p>
            <button className="btn big yellow" onClick={() => net.leave()}>
              Menu
            </button>
          </>
        )}
      </div>
    </div>
  );
}
