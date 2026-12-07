import { useState } from 'react';
import { sfx } from '../audio';
import { levelOf } from '../progress';
import { session } from '../session';
import { useStore } from '../store';
import { ErrorBox } from './common';

export function MenuScreen() {
  const { settings, progress, go, setSettings, busy } = useStore();
  const lv = levelOf(progress.xp);
  const [name, setName] = useState(settings.name);
  const needName = !name.trim();

  const run = async (f: () => Promise<void>) => {
    if (needName) return useStore.setState({ error: 'Choisissez d’abord un pseudo.' });
    sfx('click');
    useStore.setState({ busy: true, error: '' });
    try {
      await f();
    } catch (e) {
      useStore.setState({ error: (e as Error).message });
    } finally {
      useStore.setState({ busy: false });
    }
  };

  return (
    <div className="menu">
      <div className="menu-bg" />
      <div className="menu-inner">
        <div className="logo">
          <div className="logo-badge">🚓</div>
          <h1>
            CRISIS <span>COMMAND</span>
          </h1>
          <p className="tag">Gérez la foule… avec le sourire. Seul ou entre amis.</p>
        </div>

        <div className="card menu-card">
          <label className="field">
            <span>Votre pseudo</span>
            <input
              value={name}
              maxLength={16}
              placeholder="ex : Brigadier Max"
              onChange={(e) => {
                setName(e.target.value);
                setSettings({ name: e.target.value });
              }}
            />
          </label>
          <div className="level">
            <b>Niv. {lv.level}</b> · {lv.title}
            <div className="xpbar">
              <div style={{ width: `${(lv.into / lv.need) * 100}%` }} />
            </div>
          </div>

          {session.canResume && (
            <button className="btn big warn" disabled={busy} onClick={() => run(() => session.rejoin())}>
              ↩ Reprendre la partie {session.resumeCode}
            </button>
          )}
          <button
            className="btn big"
            disabled={busy}
            onClick={() => {
              if (needName) return useStore.setState({ error: 'Choisissez d’abord un pseudo.' });
              sfx('click');
              go('missions');
            }}
          >
            🎮 Jouer seul
          </button>
          <button className="btn big blue" disabled={busy} onClick={() => run(() => session.createRoom())}>
            ➕ Créer une partie
          </button>
          <button
            className="btn big green"
            disabled={busy}
            onClick={() => {
              if (needName) return useStore.setState({ error: 'Choisissez d’abord un pseudo.' });
              sfx('click');
              go('join');
            }}
          >
            🔑 Rejoindre une partie
          </button>
          {busy && <div className="muted center">Connexion au serveur…</div>}
          <ErrorBox />
          <div className="menu-row">
            <button className="btn small ghost" onClick={() => go('settings')}>
              ⚙️ Paramètres
            </button>
            <button className="btn small ghost" onClick={() => go('classement')}>
              🏆 Classement
            </button>
            <button className="btn small ghost" onClick={() => go('succes')}>
              🎖️ Succès
            </button>
            <button className="btn small ghost" onClick={() => go('aide')}>
              ❓ Aide
            </button>
          </div>
        </div>
        <p className="foot">Jeu fictif et humoristique · ville imaginaire de Valmont</p>
      </div>
    </div>
  );
}
