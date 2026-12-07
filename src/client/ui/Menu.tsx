import { useState } from 'react';
import { COLORS, POWER_INFO } from '../../shared/protocol';
import { sfx } from '../audio';
import { net } from '../net';
import { useStore } from '../store';
import { Avatar, ErrorBox } from './common';

async function run(f: () => Promise<void>) {
  sfx('click');
  useStore.setState({ busy: true, error: '' });
  try {
    await f();
  } catch (e) {
    useStore.setState({ error: (e as Error).message });
  } finally {
    useStore.setState({ busy: false });
  }
}

export function MenuScreen() {
  const { prefs, setPrefs, busy, go } = useStore();
  const [name, setName] = useState(prefs.name);
  const ok = name.trim().length > 0;
  const need = () => useStore.setState({ error: 'Choisis d’abord un pseudo !' });
  return (
    <div className="screen menu">
      <div className="floaters">
        {[0, 3, 5, 1, 6, 2].map((c, i) => (
          <Avatar key={i} color={c} hat={(['toque', 'couronne', 'beret', 'casquette', 'fleur', 'toque'] as const)[i]} size={70} className={`floater f${i}`} />
        ))}
      </div>
      <div className="menu-box">
        <h1 className="title">
          COUP <span>D’POÊLE</span>
        </h1>
        <p className="subtitle">Des patates. Des frites masquées. Une poêle. Qui ment ?</p>
        <div className="card">
          <label className="field">
            <span>Ton pseudo</span>
            <input
              value={name}
              maxLength={14}
              placeholder="ex : Patatouille"
              onChange={(e) => {
                setName(e.target.value);
                setPrefs({ name: e.target.value });
              }}
            />
          </label>
          {net.canResume && (
            <button className="btn big pink" disabled={busy} onClick={() => run(() => net.rejoin())}>
              ↩ Revenir dans la partie {net.resumeCode}
            </button>
          )}
          <button className="btn big yellow" disabled={busy} onClick={() => (ok ? run(() => net.createRoom()) : need())}>
            🍳 Créer une partie
          </button>
          <button className="btn big green" disabled={busy} onClick={() => (ok ? go('join') : need())}>
            🔑 Rejoindre une partie
          </button>
          {busy && <p className="muted center">Connexion au serveur… (jusqu’à 1 min s’il se réveille)</p>}
          <ErrorBox />
          <div className="row center">
            <button className="btn small ghost" onClick={() => go('aide')}>
              ❓ Comment jouer
            </button>
            <label className="vol">
              🔊
              <input type="range" min={0} max={1} step={0.1} value={prefs.volume} onChange={(e) => setPrefs({ volume: Number(e.target.value) })} />
            </label>
          </div>
        </div>
      </div>
    </div>
  );
}

export function JoinScreen() {
  const { busy, go } = useStore();
  const [code, setCode] = useState('');
  const join = () => code.length === 4 && run(() => net.joinRoom(code));
  return (
    <div className="screen menu">
      <div className="menu-box">
        <h2 className="title small">Rejoindre</h2>
        <div className="card">
          <p className="center">Tape le code à 4 caractères donné par le chef de la partie :</p>
          <input
            className="code-input"
            autoFocus
            value={code}
            maxLength={4}
            placeholder="ABCD"
            onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
            onKeyDown={(e) => e.key === 'Enter' && join()}
          />
          <button className="btn big green" disabled={busy || code.length !== 4} onClick={join}>
            {busy ? 'Connexion…' : 'Entrer dans la cuisine'}
          </button>
          <ErrorBox />
          <button className="btn small ghost" onClick={() => go('menu')}>
            ← Retour
          </button>
        </div>
      </div>
    </div>
  );
}

export function HelpScreen() {
  const go = useStore((s) => s.go);
  return (
    <div className="screen menu scroll">
      <div className="menu-box wide">
        <h2 className="title small">Comment jouer</h2>
        <div className="card help">
          <div className="help-grid">
            <section>
              <h3>🥔 Les Patates</h3>
              <p>Préparez le banquet du Roi Brocoli : faites vos <b>tâches</b> (cercles jaunes sur la carte). Quand la barre est pleine, vous gagnez.</p>
              <p>Trouvez un corps ? <b>Signalez-le</b>. Un doute ? Sonnez la <b>cloche</b> de la Grande Cuisine. Puis discutez et <b>votez</b> pour éjecter le suspect.</p>
            </section>
            <section>
              <h3>🍟 Les Frites Masquées</h3>
              <p>Elles ressemblent à des patates… Elles <b>éliminent</b> les patates en douce (poêle, rouleau, friteuse, enclume !), passent par les <b>placards secrets</b> et <b>sabotent</b> la cuisine.</p>
              <p>Elles gagnent quand elles sont aussi nombreuses que les patates, ou si l’incendie n’est pas éteint à temps.</p>
            </section>
            <section>
              <h3>🎮 Commandes</h3>
              <ul>
                <li>Ordi : <b>ZQSD / WASD / flèches</b> pour bouger · <b>E</b> ou Espace utiliser · <b>R</b> signaler · <b>F</b> éliminer · <b>C</b> pouvoir · <b>X</b> saboter · <b>Tab</b> carte</li>
                <li>Téléphone : <b>joystick</b> à gauche, gros boutons à droite.</li>
              </ul>
            </section>
            <section>
              <h3>✨ Pouvoirs des patates (au hasard)</h3>
              <ul>
                {Object.values(POWER_INFO).map((p) => (
                  <li key={p.name}>
                    {p.icon} <b>{p.name}</b> : {p.desc}
                  </li>
                ))}
              </ul>
            </section>
          </div>
          <p className="muted center">De 4 à 10 joueurs conseillés (minimum 3). Lancez seul pour un entraînement sans Frite. Couleurs : {COLORS.map((c) => c.name).join(', ')}.</p>
          <button className="btn big yellow" onClick={() => go('menu')}>
            Compris !
          </button>
        </div>
      </div>
    </div>
  );
}
