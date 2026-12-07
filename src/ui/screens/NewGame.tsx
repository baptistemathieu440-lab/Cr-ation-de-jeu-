import { useState } from 'react';
import { newProfile, type Profile } from '../../game/profile';
import { useApp } from '../../store/appStore';
import { ScreenFrame, Seg } from '../components/common';

const DIFF: Record<Profile['difficulty'], { l: string; d: string }> = {
  facile: { l: 'Accessible', d: 'Budget annuel 90 000 €, foules moins agressives, hiérarchie indulgente.' },
  normal: { l: 'Standard', d: 'Budget annuel 65 000 €. Équilibre recommandé.' },
  realiste: { l: 'Réaliste', d: 'Budget 45 000 €, foules plus volatiles, sanctions strictes, aucune erreur pardonnée.' },
};

export function NewGame() {
  const { go, setProfile } = useApp();
  const [name, setName] = useState('Cdt. Morel');
  const [diff, setDiff] = useState<Profile['difficulty']>('normal');
  const create = () => {
    setProfile(newProfile(name.trim() || 'Commandant', diff));
    go('missions');
  };
  return (
    <ScreenFrame title="Nouvelle carrière" crumb="Direction départementale – Valmont">
      <div className="grid2" style={{ maxWidth: 1000 }}>
        <div className="card col" style={{ gap: 16 }}>
          <div className="field">
            <label>Nom du commandant</label>
            <input className="input" value={name} maxLength={32} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && create()} autoFocus />
          </div>
          <div className="field">
            <label>Difficulté</label>
            <Seg value={diff} onChange={setDiff} options={(Object.keys(DIFF) as Profile['difficulty'][]).map((v) => ({ v, l: DIFF[v].l }))} />
            <span className="dim" style={{ fontSize: 12.5 }}>{DIFF[diff].d}</span>
          </div>
          <button className="btn primary" onClick={create} style={{ alignSelf: 'flex-start' }}>Prendre le commandement →</button>
        </div>
        <div className="card">
          <h2>Votre affectation</h2>
          <p className="dim" style={{ lineHeight: 1.6 }}>
            Vous prenez la tête du dispositif de maintien de l’ordre de <b>Valmont</b>, ville préfecture fictive. Vous disposez de deux sections
            (Alpha, Bravo), d’une équipe de médiation, de trois fourgons, d’un véhicule de commandement et d’un véhicule de secours.
          </p>
          <p className="dim" style={{ lineHeight: 1.6 }}>
            Votre mission : garantir la sécurité de tous – manifestants, passants, journalistes et agents – en respectant strictement le cadre légal.
            Chaque décision a des conséquences : rapports, enquêtes administratives, médias, budget et carrière.
          </p>
          <p className="dim" style={{ lineHeight: 1.6 }}>
            Principe de base : <b style={{ color: 'var(--txt)' }}>le dialogue d’abord</b>. La force n’est légitime qu’en dernier recours,
            proportionnée, et précédée de sommations.
          </p>
        </div>
      </div>
    </ScreenFrame>
  );
}
