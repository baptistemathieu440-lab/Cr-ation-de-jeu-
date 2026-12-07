import { useHud } from '../../store/hudStore';
import { colorFor } from '../components/common';
import { useSession } from './context';

const SPEEDS = [0.5, 1, 2, 4];

export function TopBar() {
  const s = useHud((h) => h.snap)!;
  const session = useSession();
  const t = s.metrics.tension;
  const remaining = Math.max(0, s.duration - s.time);
  const mm = Math.floor(remaining / 60);
  const ss = Math.floor(remaining % 60);
  const tLabel = t >= 80 ? 'Émeute' : t >= 60 ? 'Critique' : t >= 40 ? 'Tendue' : t >= 20 ? 'Vigilance' : 'Calme';
  return (
    <div className="topbar">
      <div className="panel">
        <div className="col" style={{ gap: 0 }}>
          <span className="dimmer upper" style={{ fontSize: 9 }}>{s.phase}</span>
          <b style={{ fontSize: 12.5, maxWidth: 190, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.missionTitle}</b>
        </div>
        <div className="col" style={{ gap: 0, alignItems: 'center' }}>
          <span className="clock">{s.clock}</span>
          <span className="dimmer mono" style={{ fontSize: 10 }}>reste {mm}:{String(ss).padStart(2, '0')} · {s.weather}</span>
        </div>
      </div>
      <div className={`panel tension ${s.riot > 0 ? 'riot' : ''}`} title="Niveau de tension de la foule">
        <div className="tl">
          <span>Tension</span>
          <span style={{ color: t >= 60 ? 'var(--red)' : t >= 40 ? 'var(--amber)' : 'var(--green)', fontWeight: 700 }}>
            {tLabel} · {Math.round(t)}
          </span>
        </div>
        <div className="tb">
          <div className="mask" style={{ left: `${t}%` }} />
          <div className="tick" style={{ left: `calc(${t}% - 1px)` }} />
        </div>
        {s.riot > 0 && <span className="red" style={{ fontSize: 10, fontWeight: 700 }}>⚠ Situation insurrectionnelle depuis {Math.round(s.riot)} s (échec à 30 s)</span>}
      </div>
      <div className="panel metrics-mini">
        <Mini l="Sécurité" v={s.metrics.civilSafety} />
        <Mini l="Agents" v={s.metrics.agentState} />
        <Mini l="Confiance" v={s.metrics.publicTrust} />
        <Mini l="Procédure" v={s.metrics.procedure} />
        <div className="metric-mini">
          <span>Coût</span>
          <b style={{ color: s.metrics.cost > s.budget ? 'var(--red)' : 'var(--txt)' }}>{Math.round(s.metrics.cost / 1000)}k<span className="dimmer" style={{ fontSize: 10 }}>/{Math.round(s.budget / 1000)}k</span></b>
        </div>
      </div>
      <div className="panel" style={{ gap: 6 }}>
        <div className="speedctl">
          <button className={s.paused ? 'on' : ''} onClick={() => session.togglePause()} title="Pause (Espace)">❚❚</button>
          {SPEEDS.map((v) => (
            <button key={v} className={!s.paused && s.speed === v ? 'on' : ''} onClick={() => session.setSpeed(v)}>×{v}</button>
          ))}
        </div>
        <button className="cmdbtn" onClick={() => useHud.getState().toggleDashboard()} title="Tableau de bord (Tab)">☰ <kbd>Tab</kbd></button>
        <button className="cmdbtn" onClick={() => { useHud.getState().setPauseMenu(true); session.togglePause(true); }} title="Menu (Échap)">⚙</button>
      </div>
    </div>
  );
}

function Mini({ l, v }: { l: string; v: number }) {
  return (
    <div className="metric-mini">
      <span>{l}</span>
      <b style={{ color: colorFor(v) }}>{Math.round(v)}</b>
    </div>
  );
}
