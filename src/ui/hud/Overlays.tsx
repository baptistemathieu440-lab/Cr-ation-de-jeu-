import { useEffect, useState } from 'react';
import { ControlsList } from '../screens/HelpScreen';
import { useHud } from '../../store/hudStore';
import { useSession } from './context';

export function Toasts() {
  const toasts = useHud((h) => h.toasts);
  const [, force] = useState(0);
  useEffect(() => {
    const t = setInterval(() => force((x) => x + 1), 500);
    return () => clearInterval(t);
  }, []);
  const now = performance.now();
  return (
    <div className="toasts">
      {toasts.filter((t) => now - t.at < 5000).map((t) => (
        <div key={t.id} className={`toast ${t.level}`}>{t.text}</div>
      ))}
    </div>
  );
}

const MODE_TEXT = {
  arrest: 'INTERPELLATION – cliquez sur l’individu à interpeller (Échap pour annuler)',
  gas: 'MOYENS LACRYMOGÈNES – cliquez sur la zone visée (Échap pour annuler)',
  face: 'ORIENTATION – cliquez dans la direction à faire face',
  embark: 'EMBARQUEMENT – cliquez sur un véhicule',
} as const;

export function ModeBanner() {
  const mode = useHud((h) => h.snap!.mode);
  if (mode === 'none') return null;
  return <div className="modebanner" style={mode === 'gas' || mode === 'arrest' ? { borderColor: 'var(--red)', background: 'rgba(255,71,87,0.15)' } : undefined}>{MODE_TEXT[mode]}</div>;
}

export function Decisions() {
  const decisions = useHud((h) => h.snap!.decisions);
  const time = useHud((h) => h.snap!.time);
  const session = useSession();
  if (!decisions.length) return null;
  return (
    <div className="decisions">
      {decisions.slice(0, 2).map((d) => (
        <div key={d.id} className="panel decision">
          <div className="panel-h">
            ⚠ {d.title}
            {d.deadline > 0 && <span className="tag mono">{Math.max(0, Math.ceil(d.deadline - time))} s</span>}
          </div>
          <div className="panel-b col" style={{ gap: 8 }}>
            <span style={{ fontSize: 12.5, lineHeight: 1.45 }}>{d.text}</span>
            <div className="col" style={{ gap: 5 }}>
              {d.choices.map((c, i) => (
                <button key={i} className="btn small" style={{ justifyContent: 'flex-start', whiteSpace: 'normal', textAlign: 'left' }} onClick={() => session.decide(d.id, i)}>
                  <b>{c.label}</b>
                  <span className="dim" style={{ fontWeight: 400 }}>{c.desc}</span>
                </button>
              ))}
              {d.pos && <button className="btn small ghost" onClick={() => session.focusPoint(d.pos!.x, d.pos!.z)}>📍 Voir le lieu</button>}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

export function SelectionBox() {
  const box = useHud((h) => h.box);
  if (!box) return null;
  const x = Math.min(box.x0, box.x1);
  const y = Math.min(box.y0, box.y1);
  return <div className="selbox" style={{ left: x, top: y, width: Math.abs(box.x1 - box.x0), height: Math.abs(box.y1 - box.y0) }} />;
}

export function PauseMenu() {
  const session = useSession();
  const [confirm, setConfirm] = useState(false);
  const [help, setHelp] = useState(false);
  const resume = () => {
    useHud.getState().setPauseMenu(false);
    session.togglePause(false);
  };
  return (
    <div className="overlay">
      <div className="panel pause-menu" style={{ width: help ? 520 : 340 }}>
        <h3 className="upper" style={{ textAlign: 'center', letterSpacing: '0.3em' }}>Pause</h3>
        <button className="btn primary" onClick={resume}>Reprendre</button>
        <button className="btn" onClick={() => { useHud.getState().setPauseMenu(false); useHud.getState().toggleDashboard(true); }}>Tableau de bord</button>
        <button className="btn" onClick={() => setHelp(!help)}>{help ? 'Masquer l’aide' : 'Aide & commandes'}</button>
        {help && <div className="card" style={{ maxHeight: 320, overflow: 'auto' }}><ControlsList compact /></div>}
        {!confirm ? (
          <button className="btn danger" onClick={() => setConfirm(true)}>Abandonner l’opération</button>
        ) : (
          <div className="card col">
            <span style={{ fontSize: 12.5 }}>L’abandon compte comme un échec et sera inscrit dans votre dossier.</span>
            <div className="row">
              <button className="btn small" onClick={() => setConfirm(false)}>Annuler</button>
              <button className="btn small danger" onClick={() => { useHud.getState().setPauseMenu(false); session.abandon(); }}>Confirmer l’abandon</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
