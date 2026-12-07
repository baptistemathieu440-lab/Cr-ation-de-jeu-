import { useEffect, useRef, useState } from 'react';
import { audio } from '../../audio/AudioEngine';
import { GameSession } from '../../game/GameSession';
import { missionById } from '../../missions/defs';
import { useApp } from '../../store/appStore';
import { useHud } from '../../store/hudStore';
import { Hud } from '../hud/Hud';
import { SessionContext } from '../hud/context';

const TIPS = [
  'Le dialogue d’abord : l’équipe de médiation fait baisser la colère des manifestants proches (touche M).',
  'Deux sommations (touche N) sont obligatoires avant tout usage de moyens lacrymogènes ou du lanceur d’eau.',
  'Une interpellation n’est justifiée que si l’individu a commis une infraction constatée (marqueur rouge au-dessus de sa tête).',
  'Des agents fatigués et stressés commettent davantage de fautes individuelles : pensez à la relève (touche R).',
  'Les journalistes filment : toute faute commise devant eux a un impact médiatique amplifié.',
  'Clic droit pour déplacer, clic droit maintenu + glisser pour orienter la formation.',
  'Tab ouvre le tableau de bord de commandement ; Espace met en pause pour donner vos ordres sereinement.',
  'Une posture « Fermeté » dissuade les casseurs mais irrite les manifestants pacifiques.',
];

const STAGES = ['Génération de la ville et des réseaux de navigation', 'Déploiement des forces et de la population', 'Construction de la scène 3D', 'Compilation des shaders', 'Prise de commandement'];

export function GameScreen() {
  const { setup, profile, settings, setProfile, setReport, go, screen } = useApp();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [session, setSession] = useState<GameSession | null>(null);
  const [stage, setStage] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [tip] = useState(() => TIPS[Math.floor(Math.random() * TIPS.length)]);
  const mission = setup ? missionById(setup.missionId) : undefined;

  useEffect(() => {
    if (!setup || !profile) {
      go('missions');
      return;
    }
    let cancelled = false;
    let sess: GameSession | null = null;
    const next = (fn: () => void, delay = 30) =>
      new Promise<void>((resolve, reject) =>
        setTimeout(() => {
          if (cancelled) return reject(new Error('cancelled'));
          try {
            fn();
            resolve();
          } catch (e) {
            reject(e);
          }
        }, delay),
      );
    useHud.getState().reset();
    (async () => {
      let sim: ReturnType<typeof GameSession.createSimulation> | null = null;
      await next(() => setStage(0), 10);
      await next(() => {
        sim = GameSession.createSimulation(setup, profile, settings);
        setStage(2);
      });
      await next(() => {
        sess = new GameSession(canvasRef.current!, sim!, profile, settings, (report, newProfile) => {
          setProfile(newProfile);
          setReport(report);
          go('report');
        });
        setStage(3);
      });
      await next(() => {
        sess!.view.warmup();
        setStage(4);
      });
      await next(() => {
        sess!.view.resize();
        sess!.start();
        sess!.pushHud();
        setSession(sess);
        audio.ensure();
        useApp.setState({ screen: 'game' });
      }, 120);
    })().catch((e: Error) => {
      if (e.message !== 'cancelled') {
        console.error(e);
        setError(e.message || String(e));
      }
    });
    return () => {
      cancelled = true;
      sess?.dispose();
      setSession(null);
    };
    // la session est créée une seule fois par montage
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="game">
      <canvas ref={canvasRef} className="view" tabIndex={0} />
      {session && (
        <SessionContext.Provider value={session}>
          <Hud />
        </SessionContext.Provider>
      )}
      {(screen === 'loading' || !session) && (
        <div className="loading">
          <span className="dimmer upper" style={{ fontSize: 12 }}>Opération</span>
          <h2>{mission?.title ?? '…'}</h2>
          <span className="dim">{mission?.location}</span>
          <div className="prog"><i style={{ width: `${((stage + 1) / STAGES.length) * 100}%` }} /></div>
          <span className="step">{error ? `Erreur : ${error}` : `${STAGES[stage]}…`}</span>
          <p className="tip">💡 {tip}</p>
          {error && <button className="btn" onClick={() => go('missions')}>Retour</button>}
        </div>
      )}
    </div>
  );
}
