import { useEffect, useState } from 'react';
import { MISSIONS, missionById } from '../../shared/missions';
import type { LeaderboardEntry } from '../../shared/protocol';
import { setVolume, sfx } from '../audio';
import { ACHIEVEMENTS, levelOf } from '../progress';
import { session } from '../session';
import { useStore } from '../store';
import { Difficulty, Page, Stars } from './common';

export function MissionsScreen() {
  const best = useStore((s) => s.progress.best);
  return (
    <Page title="Jouer seul – choisissez une mission" wide>
      <div className="mission-cards">
        {MISSIONS.map((m) => (
          <button
            key={m.id}
            className="mcard"
            data-testid={`mission-${m.id}`}
            onClick={() => {
              sfx('click');
              session.startSolo(m.id);
            }}
          >
            <div className="emoji big">{m.emoji}</div>
            <b>{m.title}</b>
            <small>{m.pitch}</small>
            <div className="mmeta">
              <Difficulty d={m.difficulty} /> · {Math.round(m.duration / 60)} min · {m.squads} escouades
            </div>
            <div className="mbest">{best[m.id] ? <>Record {best[m.id].score} <Stars n={best[m.id].stars} size={14} /></> : <span className="muted">Jamais jouée</span>}</div>
          </button>
        ))}
      </div>
      <p className="muted small">En solo vous contrôlez toutes les unités. Vous pouvez mettre en pause et accélérer le temps.</p>
    </Page>
  );
}

export function SettingsScreen() {
  const { settings, setSettings, setProgress } = useStore();
  return (
    <Page title="Paramètres">
      <label className="field">
        <span>Pseudo</span>
        <input value={settings.name} maxLength={16} onChange={(e) => setSettings({ name: e.target.value })} />
      </label>
      <label className="field">
        <span>Volume ({Math.round(settings.volume * 100)}%)</span>
        <input
          type="range"
          min={0}
          max={1}
          step={0.05}
          value={settings.volume}
          onChange={(e) => {
            setSettings({ volume: Number(e.target.value) });
            setVolume(Number(e.target.value));
          }}
          onMouseUp={() => sfx('ok')}
        />
      </label>
      <label className="check">
        <input type="checkbox" checked={settings.showNames} onChange={(e) => setSettings({ showNames: e.target.checked })} /> Afficher le nom des joueurs au-dessus des escouades
      </label>
      <label className="field">
        <span>Adresse du serveur multijoueur (laisser vide = automatique)</span>
        <input value={settings.serverUrl} placeholder={session.serverUrl()} onChange={(e) => setSettings({ serverUrl: e.target.value.trim() })} />
      </label>
      <button
        className="btn small ghost danger"
        onClick={() => {
          if (confirm('Effacer toute votre progression (XP, records, succès) ?')) setProgress({ xp: 0, games: 0, wins: 0, best: {}, achievements: [], local: [] });
        }}
      >
        🗑️ Réinitialiser la progression
      </button>
    </Page>
  );
}

export function LeaderboardScreen() {
  const local = useStore((s) => s.progress.local);
  const [server, setServer] = useState<Record<string, LeaderboardEntry[]> | null>(null);
  const [err, setErr] = useState(false);
  const [tab, setTab] = useState(MISSIONS[0].id);
  useEffect(() => {
    session
      .fetchLeaderboard()
      .then(setServer)
      .catch(() => setErr(true));
  }, []);
  const rows = (list: LeaderboardEntry[]) =>
    list.length ? (
      <ol className="board">
        {list.slice(0, 10).map((e, i) => (
          <li key={i}>
            <span className="rank">{i + 1}</span>
            <span className="pname">{e.players.join(', ')}</span>
            <span className="muted">{e.mode === 'multi' ? '👥' : '👤'}</span>
            <Stars n={e.stars} size={13} />
            <b>{e.score}</b>
          </li>
        ))}
      </ol>
    ) : (
      <p className="muted">Aucun score pour l’instant.</p>
    );
  return (
    <Page title="Classement" wide>
      <div className="tabs">
        {MISSIONS.map((m) => (
          <button key={m.id} className={tab === m.id ? 'on' : ''} onClick={() => setTab(m.id)}>
            {m.emoji} {m.title}
          </button>
        ))}
      </div>
      <div className="lb-grid">
        <div>
          <h3>🌍 Serveur</h3>
          {server ? rows(server[tab] ?? []) : err ? <p className="muted">Serveur indisponible.</p> : <p className="muted">Chargement…</p>}
        </div>
        <div>
          <h3>💻 Sur cet ordinateur</h3>
          {rows(local.filter((e) => e.missionId === tab).sort((a, b) => b.score - a.score))}
        </div>
      </div>
      <p className="muted small">Mission : {missionById(tab).pitch}</p>
    </Page>
  );
}

export function AchievementsScreen() {
  const p = useStore((s) => s.progress);
  const lv = levelOf(p.xp);
  return (
    <Page title="Succès & progression" wide>
      <div className="level big">
        <b>Niveau {lv.level}</b> · {lv.title} · {p.xp} XP · {p.games} parties · {p.wins} victoires
        <div className="xpbar">
          <div style={{ width: `${(lv.into / lv.need) * 100}%` }} />
        </div>
      </div>
      <div className="ach-grid">
        {ACHIEVEMENTS.map((a) => (
          <div key={a.id} className={`ach ${p.achievements.includes(a.id) ? 'got' : ''}`}>
            <span className="i">{a.icon}</span>
            <b>{a.title}</b>
            <small>{a.desc}</small>
          </div>
        ))}
      </div>
    </Page>
  );
}

export function HelpScreen() {
  return (
    <Page title="Comment jouer" wide>
      <div className="help">
        <section>
          <h3>🎯 Le but</h3>
          <p>
            Encadrez des événements dans la ville de Valmont : remplissez les objectifs affichés en haut de l’écran avant la fin du temps, sans laisser la
            <b> tension</b> exploser. Si la tension reste au maximum trop longtemps, c’est l’émeute et la mission échoue.
          </p>
        </section>
        <section>
          <h3>🖱️ Commandes</h3>
          <ul>
            <li><b>Clic gauche</b> sur un de vos policiers : sélectionne son escouade (Maj = ajouter).</li>
            <li><b>Glisser</b> avec le clic gauche : sélection multiple. <b>Tab</b> : tout sélectionner. <b>1-9</b> : une escouade.</li>
            <li><b>Clic sur le sol</b> ou <b>clic droit</b> : déplacer la sélection.</li>
            <li><b>Clic sur un ⚠️</b> : interpeller ce fauteur de troubles (ou bouton Interpeller puis clic).</li>
            <li><b>Molette</b> : zoom · <b>clic droit maintenu</b>, <b>ZQSD</b> ou flèches : déplacer la vue · <b>Espace</b> : vue d’ensemble.</li>
            <li>Raccourcis : L ligne · G groupe · F dialoguer · R repousser · E interpeller · X stop · H sirène · C arroser.</li>
          </ul>
        </section>
        <section>
          <h3>👮 Vos unités</h3>
          <ul>
            <li><b>Ligne</b> : un mur de boucliers qui bloque la foule. <b>Groupe</b> : plus mobile.</li>
            <li><b>Dialoguer</b> 💬 : calme les gens autour (cercle vert). La meilleure arme !</li>
            <li><b>Repousser</b> ✋ : fait reculer la foule devant la ligne, mais énerve un peu.</li>
            <li><b>Fourgon</b> 🚐 : sirène. <b>Canon à eau</b> 💦 : refroidit les plus excités (réserve limitée).</li>
            <li>Interpeller un <b>innocent</b> coûte cher en points et fait monter la tension. Visez les ⚠️ !</li>
          </ul>
        </section>
        <section>
          <h3>👥 Multijoueur</h3>
          <p>
            Un joueur clique sur <b>Créer une partie</b> et donne le code à 5 caractères à ses amis, qui cliquent sur <b>Rejoindre</b>. Jusqu’à 8 joueurs : chacun contrôle ses
            propres escouades (anneau de sa couleur). En cas de coupure, le jeu se reconnecte tout seul ; vous avez 2 minutes pour revenir.
          </p>
        </section>
      </div>
    </Page>
  );
}
