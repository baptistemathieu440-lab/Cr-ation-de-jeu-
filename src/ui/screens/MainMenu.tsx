import { useEffect, useRef, useState } from 'react';
import { rankForXp } from '../../data/ranks';
import { newProfile } from '../../game/profile';
import { QUALITY } from '../../game/settings';
import { missionById } from '../../missions/defs';
import { GameRenderer } from '../../render/GameRenderer';
import { SIM_DT, Simulation } from '../../sim/Simulation';
import { useApp } from '../../store/appStore';
import { Shield, formatMoneyShort } from '../components/common';

/** Arrière-plan vivant : la ville de Valmont au crépuscule, simulée en direct */
function MenuBackground() {
  const ref = useRef<HTMLCanvasElement>(null);
  const quality = useApp((s) => s.settings.quality);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    let disposed = false;
    let raf = 0;
    let view: GameRenderer | null = null;
    // création différée : laisse le menu s’afficher immédiatement
    const timer = window.setTimeout(() => {
      if (disposed) return;
      try {
        const base = missionById('m03')!;
        const mission = { ...base, startHour: 20.6, timeScale: 0.02, durationSec: 100000, events: [], objectives: [] };
        const profile = newProfile('Démo', 'normal');
        const preset = { ...QUALITY[quality === 'ultra' ? 'high' : quality], bloom: false };
        const sim = new Simulation({ mission, profile, deployment: { unitIds: ['alpha', 'bravo', 'med'], vehicleIds: profile.fleet.map((f) => f.id) }, seed: 1234, weather: 'clear', maxCrowd: 120 });
        view = new GameRenderer(canvas, preset, sim);
        view.cam.focus(0, 0, 120);
        view.cam.pitch = 0.5;
        let last = performance.now();
        let acc = 0;
        const loop = (t: number) => {
          if (disposed || !view) return;
          raf = requestAnimationFrame(loop);
          const dt = Math.min(0.1, (t - last) / 1000);
          last = t;
          acc += dt;
          while (acc >= SIM_DT) {
            if (!sim.ended) sim.step();
            acc -= SIM_DT;
          }
          view.cam.rotate(dt * 0.035, 0);
          view.render(sim, dt, { selectedCops: new Set(), hovered: -1, inspected: -1, unitColors: new Map() }, null);
        };
        raf = requestAnimationFrame(loop);
      } catch (err) {
        console.warn('Arrière-plan 3D indisponible', err);
      }
    }, 60);
    const onResize = () => view?.resize();
    window.addEventListener('resize', onResize);
    return () => {
      disposed = true;
      clearTimeout(timer);
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', onResize);
      view?.dispose();
    };
  }, [quality]);
  return (
    <div className="menu-bg">
      <canvas ref={ref} />
    </div>
  );
}

export function MainMenu() {
  const { profile, go, setProfile } = useApp();
  const [confirmNew, setConfirmNew] = useState(false);
  const rank = profile ? rankForXp(profile.xp) : null;
  return (
    <div className="screen" style={{ background: '#05070a' }}>
      <MenuBackground />
      <div className="menu-vignette" />
      <div className="light-bar" />
      <div className="menu">
        <div className="logo">
          <div className="mark">
            <Shield size={46} />
            <h1>CRISIS<br />COMMAND</h1>
          </div>
          <div className="sub">Advanced Police Simulator</div>
        </div>
        {profile && rank && (
          <div className="menu-profile">
            <span>{rank.title} <b style={{ color: 'var(--txt)' }}>{profile.commander}</b></span>
            <span>Budget {formatMoneyShort(profile.budget)}</span>
            <span>{profile.history.length} opération(s)</span>
          </div>
        )}
        <div className="menu-items">
          {profile ? (
            <button className="menu-item main" onClick={() => go('missions')}>Continuer la carrière <small>Sélection d’opération</small></button>
          ) : null}
          <button className={`menu-item ${profile ? '' : 'main'}`} onClick={() => (profile ? setConfirmNew(true) : go('newgame'))}>
            Nouvelle carrière <small>Créer un commandant</small>
          </button>
          <button className="menu-item" disabled={!profile} onClick={() => go('career')}>Carrière <small>Grade, progression</small></button>
          <button className="menu-item" disabled={!profile} onClick={() => go('personnel')}>Personnel <small>Unités, formations</small></button>
          <button className="menu-item" disabled={!profile} onClick={() => go('fleet')}>Véhicules <small>Parc, entretien</small></button>
          <button className="menu-item" disabled={!profile} onClick={() => go('inventory')}>Équipement <small>Armurerie, stocks</small></button>
          <button className="menu-item" disabled={!profile} onClick={() => go('stats')}>Statistiques</button>
          <button className="menu-item" disabled={!profile} onClick={() => go('reports')}>Rapports <small>Archives</small></button>
          <button className="menu-item" onClick={() => go('settings')}>Paramètres</button>
          <button className="menu-item" onClick={() => go('help')}>Aide &amp; commandes</button>
        </div>
      </div>
      {confirmNew && (
        <div className="overlay">
          <div className="panel" style={{ width: 420, padding: 20 }}>
            <h3>Nouvelle carrière ?</h3>
            <p className="dim">La carrière actuelle de {profile?.commander} sera définitivement effacée.</p>
            <div className="row" style={{ justifyContent: 'flex-end' }}>
              <button className="btn" onClick={() => setConfirmNew(false)}>Annuler</button>
              <button className="btn danger" onClick={() => { setProfile(null); setConfirmNew(false); go('newgame'); }}>Effacer et recommencer</button>
            </div>
          </div>
        </div>
      )}
      <div className="menu-footer">Simulation fictive – ville de Valmont · v0.1 · Données sauvegardées localement</div>
    </div>
  );
}
