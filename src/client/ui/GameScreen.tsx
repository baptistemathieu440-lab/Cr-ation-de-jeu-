import { useEffect, useState } from 'react';
import { missionById } from '../../shared/missions';
import * as act from '../actions';
import { sfx } from '../audio';
import { PhaserGame } from '../game/PhaserGame';
import { ACHIEVEMENTS } from '../progress';
import { session } from '../session';
import { useStore } from '../store';
import { Chat } from './Lobby';
import { Stars } from './common';

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export function GameScreen() {
  const start = useStore((s) => s.start);
  const result = useStore((s) => s.result);
  const [brief, setBrief] = useState(true);
  if (!start) return null;
  const m = missionById(start.missionId);
  return (
    <div className="game">
      <PhaserGame />
      <TopBar />
      <Objectives />
      <SidePanel />
      <ActionBar />
      <Toasts />
      <ConnOverlay />
      {brief && !result && (
        <div className="overlay">
          <div className="card brief-card">
            <div className="emoji big">{m.emoji}</div>
            <h2>{m.title}</h2>
            <p>{m.briefing}</p>
            <ul className="tips">
              <li>🖱️ <b>Clic</b> sur un policier (anneau de votre couleur) = sélectionner son escouade · <b>glisser</b> = sélection multiple</li>
              <li>🖱️ <b>Clic sur le sol</b> (ou clic droit) = déplacer · <b>clic sur un ⚠️</b> = interpeller</li>
              <li>🎥 Molette = zoom · clic droit maintenu ou ZQSD/flèches = déplacer la vue · Espace = recentrer</li>
            </ul>
            <button className="btn big green" onClick={() => setBrief(false)} data-testid="go">
              C’est parti !
            </button>
          </div>
        </div>
      )}
      {result && <EndScreen />}
    </div>
  );
}

function TopBar() {
  const hud = useStore((s) => s.hud);
  const start = useStore((s) => s.start)!;
  const mode = useStore((s) => s.mode);
  const paused = useStore((s) => s.soloPaused);
  const speed = useStore((s) => s.soloSpeed);
  const m = missionById(start.missionId);
  const tension = hud?.tension ?? 0;
  const tcol = tension < 40 ? '#3ddc97' : tension < 65 ? '#ffb020' : '#e5383b';
  return (
    <div className="topbar">
      <div className="tb-title">
        {m.emoji} <b>{m.title}</b>
        <small>{hud?.phase ?? '…'}</small>
      </div>
      <div className="tb-timer" data-testid="timer">
        ⏱ {hud ? fmt(Math.max(0, hud.duration - hud.t)) : '--:--'}
      </div>
      <div className="tb-tension">
        <span>Tension</span>
        <div className="gauge">
          <div style={{ width: `${tension}%`, background: tcol }} />
        </div>
        <b style={{ color: tcol }}>{Math.round(tension)}</b>
        {hud && hud.riot > 0 && <span className="pill warn blink">ÉMEUTE {hud.riot}%</span>}
      </div>
      <div className="tb-score">
        Score équipe <b>{hud?.teamScore ?? 0}</b>
      </div>
      <div className="tb-right">
        {mode === 'solo' && (
          <>
            <button className="btn small" onClick={() => useStore.setState({ soloPaused: !paused })} title="Pause">
              {paused ? '▶ Reprendre' : '❚❚ Pause'}
            </button>
            <button className="btn small" onClick={() => useStore.setState({ soloSpeed: speed >= 2 ? 1 : 2 })} title="Vitesse">
              x{speed}
            </button>
          </>
        )}
        <button
          className="btn small ghost"
          onClick={() => {
            if (confirm(mode === 'multi' ? 'Quitter la partie ? Vos unités seront confiées à un autre joueur.' : 'Abandonner la mission ?')) session.leave();
          }}
        >
          ✖ Quitter
        </button>
      </div>
    </div>
  );
}

function Objectives() {
  const hud = useStore((s) => s.hud);
  if (!hud) return null;
  return (
    <div className="objectives">
      {hud.objectives.map((o, i) => (
        <div key={i} className={`obj ${o.status === 'réussi' ? 'ok' : o.status === 'échoué' ? 'ko' : ''}`}>
          <span>{o.status === 'réussi' ? '✅' : o.status === 'échoué' ? '❌' : o.primary ? '🎯' : '⭐'}</span>
          <span>
            {o.label}
            <small>{o.detail}</small>
          </span>
        </div>
      ))}
    </div>
  );
}

function SidePanel() {
  const start = useStore((s) => s.start)!;
  const lobby = useStore((s) => s.lobby);
  const hud = useStore((s) => s.hud);
  const myId = useStore((s) => s.myId);
  const mode = useStore((s) => s.mode);
  const [open, setOpen] = useState(true);
  const players = lobby?.players ?? start.players;
  return (
    <div className={`side ${open ? '' : 'closed'}`}>
      <button className="side-toggle" onClick={() => setOpen(!open)}>
        {open ? '›' : '‹'}
      </button>
      {open && (
        <>
          <h4>Joueurs</h4>
          <ul className="players small" data-testid="players">
            {players.map((p) => {
              const units = hud?.squads.filter((q) => q.owner === p.id).length ?? 0;
              return (
                <li key={p.id} className={p.connected ? '' : 'off'}>
                  <span className="dot" style={{ background: p.color }} />
                  <span className="pname">
                    {p.name}
                    {p.id === myId && ' (vous)'}
                  </span>
                  <span className="muted">{units}🛡️</span>
                  <b>{hud?.scores[p.id] ?? 0}</b>
                  {!p.connected && <span className="pill warn">⚡</span>}
                </li>
              );
            })}
          </ul>
          <MyUnits />
          {mode === 'multi' && (
            <>
              <h4>Discussion</h4>
              <Chat compact />
            </>
          )}
        </>
      )}
    </div>
  );
}

function MyUnits() {
  const hud = useStore((s) => s.hud);
  const myId = useStore((s) => s.myId);
  const selS = useStore((s) => s.selSquads);
  const selV = useStore((s) => s.selVehicles);
  const select = useStore((s) => s.select);
  if (!hud) return null;
  const squads = hud.squads.filter((q) => q.owner === myId);
  const vehicles = hud.vehicles.filter((v) => v.owner === myId);
  const act2 = { aucune: '', dialogue: '💬', repousser: '✋' };
  return (
    <>
      <h4>Mes unités</h4>
      <div className="units" data-testid="my-units">
        {squads.map((q, i) => (
          <button
            key={q.id}
            className={`unit ${selS.includes(q.id) ? 'sel' : ''}`}
            onClick={(e) => {
              select([q.id], [], e.shiftKey);
              sfx('select');
            }}
          >
            <span className="k">{i + 1}</span>🛡️ {q.name}
            <small>
              {q.size}/5 · {q.mode === 'ligne' ? 'ligne' : 'groupe'} {act2[q.action]}
            </small>
          </button>
        ))}
        {vehicles.map((v) => (
          <button
            key={`v${v.id}`}
            className={`unit ${selV.includes(v.id) ? 'sel' : ''}`}
            onClick={(e) => {
              select([], [v.id], e.shiftKey);
              sfx('select');
            }}
          >
            {v.kind === 'canon' ? '💦' : '🚐'} {v.name}
            <small>{v.kind === 'canon' ? `eau ${v.water}%` : `${v.detainees} interpellé(s)`}</small>
          </button>
        ))}
        {!squads.length && !vehicles.length && <div className="muted small">Aucune unité.</div>}
      </div>
    </>
  );
}

function ActionBar() {
  const hud = useStore((s) => s.hud);
  const selS = useStore((s) => s.selSquads);
  const selV = useStore((s) => s.selVehicles);
  const arrestMode = useStore((s) => s.arrestMode);
  const squads = hud?.squads.filter((q) => selS.includes(q.id)) ?? [];
  const vehicles = hud?.vehicles.filter((v) => selV.includes(v.id)) ?? [];
  const all = (f: (q: (typeof squads)[number]) => boolean) => squads.length > 0 && squads.every(f);
  const hasCanon = vehicles.some((v) => v.kind === 'canon');
  return (
    <div className="actionbar">
      <div className="ab-info">
        {squads.length || vehicles.length ? (
          <>
            <b>{[...squads.map((q) => q.name), ...vehicles.map((v) => v.name)].join(', ')}</b>
            <small>Clic sur le sol pour déplacer</small>
          </>
        ) : (
          <>
            <b>Aucune sélection</b>
            <small>Cliquez sur vos policiers · Tab = tout</small>
          </>
        )}
      </div>
      <div className="ab-group">
        <Btn k="L" on={all((q) => q.mode === 'ligne')} dis={!squads.length} onClick={() => act.setMode('ligne')} label="Ligne" icon="🧱" tip="Formation en ligne : bloque le passage" />
        <Btn k="G" on={all((q) => q.mode === 'groupe')} dis={!squads.length} onClick={() => act.setMode('groupe')} label="Groupe" icon="👥" tip="Groupe compact et mobile" />
      </div>
      <div className="ab-group">
        <Btn k="F" on={all((q) => q.action === 'dialogue')} dis={!squads.length} onClick={() => act.setAction('dialogue')} label="Dialoguer" icon="💬" tip="Calme la foule autour de l’escouade" />
        <Btn k="R" on={all((q) => q.action === 'repousser')} dis={!squads.length} onClick={() => act.setAction('repousser')} label="Repousser" icon="✋" tip="Fait reculer la foule devant l’escouade (énerve un peu)" />
        <Btn k="E" on={arrestMode} dis={!squads.length} onClick={act.toggleArrest} label="Interpeller" icon="🚔" tip="Puis cliquez sur un manifestant (⚠️ = fauteur de troubles)" />
        <Btn k="X" on={false} dis={!squads.length} onClick={() => act.setAction('aucune')} label="Stop" icon="✋🏻" tip="Arrête l’action en cours" />
      </div>
      <div className="ab-group">
        <Btn k="H" on={false} dis={!vehicles.length} onClick={act.siren} label="Sirène" icon="🚨" tip="Disperse les curieux… et énerve un peu" />
        <Btn k="C" on={false} dis={!hasCanon} onClick={act.spray} label="Arroser" icon="💦" tip="Canon à eau (consomme de l’eau)" />
      </div>
    </div>
  );
}

function Btn({ k, on, dis, onClick, label, icon, tip }: { k: string; on: boolean; dis: boolean; onClick: () => void; label: string; icon: string; tip: string }) {
  return (
    <button className={`abtn ${on ? 'on' : ''}`} disabled={dis} onClick={onClick} title={`${tip} [${k}]`}>
      <span className="i">{icon}</span>
      <span>{label}</span>
      <kbd>{k}</kbd>
    </button>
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
        .filter((t) => now - t.at < 6000)
        .map((t) => (
          <div key={t.id} className={`toast ${t.level}`}>
            {t.text}
          </div>
        ))}
    </div>
  );
}

function ConnOverlay() {
  const conn = useStore((s) => s.conn);
  const mode = useStore((s) => s.mode);
  if (mode !== 'multi' || conn === 'ok') return null;
  return (
    <div className="overlay">
      <div className="card center">
        {conn === 'reconnexion' ? (
          <>
            <h2>📡 Connexion perdue</h2>
            <p>Reconnexion automatique en cours… Vos unités vous attendent (2 minutes).</p>
          </>
        ) : (
          <>
            <h2>❌ Impossible de reprendre la partie</h2>
            <p>La partie n’existe plus ou le délai est dépassé.</p>
            <button className="btn big" onClick={() => session.leave()}>
              Retour au menu
            </button>
          </>
        )}
      </div>
    </div>
  );
}

function EndScreen() {
  const r = useStore((s) => s.result)!;
  const reward = useStore((s) => s.reward);
  const mode = useStore((s) => s.mode);
  const lobby = useStore((s) => s.lobby);
  const myId = useStore((s) => s.myId);
  const ranking = [...r.players].sort((a, b) => b.score - a.score);
  return (
    <div className="overlay">
      <div className="card end-card" data-testid="end">
        <h2 className={r.success ? 'win' : 'lose'}>{r.success ? '🎉 Mission réussie !' : '💥 Mission échouée'}</h2>
        <p className="muted">{r.reason}</p>
        <Stars n={r.stars} size={42} />
        <div className="end-score">
          Score <b>{r.score}</b>
        </div>
        <div className="end-grid">
          <div>
            <h4>Objectifs</h4>
            {r.objectives.map((o, i) => (
              <div key={i} className={`obj ${o.status === 'réussi' ? 'ok' : 'ko'}`}>
                {o.status === 'réussi' ? '✅' : '❌'} {o.label} <small>{o.detail}</small>
              </div>
            ))}
            <h4>Statistiques</h4>
            <div className="stats">
              <span>Tension moy. {r.stats.avgTension}</span>
              <span>Interpellations {r.stats.arrests}</span>
              <span>Erreurs {r.stats.wrongArrests}</span>
              <span>Blessés {r.stats.injuries}</span>
              <span>Vitrines {r.stats.shopDamage}%</span>
            </div>
          </div>
          <div>
            <h4>Podium</h4>
            <ol className="podium">
              {ranking.map((p, i) => (
                <li key={p.id} className={p.id === myId ? 'me' : ''}>
                  <span>{['🥇', '🥈', '🥉'][i] ?? `${i + 1}.`}</span>
                  <span className="dot" style={{ background: p.color }} />
                  <span className="pname">{p.name}</span>
                  <b>{p.score}</b>
                  <small>
                    {p.arrests} interp. · {p.wrongArrests} erreur(s) · {p.calmSeconds}s de dialogue
                  </small>
                </li>
              ))}
            </ol>
            {reward && (
              <div className="reward">
                +{reward.xp} XP
                {reward.unlocked.map((id) => {
                  const a = ACHIEVEMENTS.find((x) => x.id === id);
                  return a ? (
                    <div key={id} className="ach-new">
                      {a.icon} Succès débloqué : <b>{a.title}</b>
                    </div>
                  ) : null;
                })}
              </div>
            )}
          </div>
        </div>
        <div className="end-actions">
          {mode === 'solo' ? (
            <button className="btn big green" onClick={() => session.startSolo(r.missionId)}>
              🔁 Rejouer
            </button>
          ) : lobby?.hostId === myId ? (
            <button className="btn big green" onClick={() => session.backToLobby()}>
              🔁 Retour au salon
            </button>
          ) : (
            <button className="btn big green" onClick={() => useStore.setState({ screen: 'lobby', result: null, hud: null })}>
              🔁 Retour au salon
            </button>
          )}
          <button className="btn big ghost" onClick={() => session.leave()}>
            🏠 Menu
          </button>
        </div>
      </div>
    </div>
  );
}
