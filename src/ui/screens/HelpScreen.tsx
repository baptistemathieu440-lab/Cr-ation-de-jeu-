import { useApp } from '../../store/appStore';
import { ScreenFrame } from '../components/common';

const CONTROLS: [string, [string, string][]][] = [
  ['Caméra', [
    ['ZQSD / WASD / flèches', 'Déplacer la caméra'],
    ['A / E (ou Q / E en QWERTY)', 'Pivoter la caméra'],
    ['Molette / pincement', 'Zoom'],
    ['Clic molette (+ Maj)', 'Pivoter (déplacer)'],
    ['C', 'Vue tactique ⇄ vue immersive (commandant)'],
    ['Mini-carte : clic', 'Centrer la vue'],
  ]],
  ['Sélection', [
    ['Clic gauche', 'Sélectionner l’unité d’un agent / un véhicule / inspecter un civil'],
    ['Alt/Ctrl + clic', 'Sélectionner un agent individuel'],
    ['Maj + clic', 'Ajouter à la sélection'],
    ['Glisser (clic gauche)', 'Cadre de sélection'],
    ['1 – 8', 'Sélectionner une unité (Alt : centrer)'],
    ['9', 'Commandant (votre avatar)'],
  ]],
  ['Ordres', [
    ['Clic droit', 'Déplacer la sélection (tactile : toucher)'],
    ['Clic droit maintenu + glisser', 'Déplacer et orienter la formation'],
    ['Maj + 1 – 6', 'Formations : ligne, double ligne, colonne, coin, cercle, dispersée'],
    ['H', 'Tenir la position'],
    ['M', 'Dialoguer avec la foule'],
    ['O', 'Orienter (puis clic)'],
    ['K', 'Porter secours aux blessés'],
    ['V', 'Évacuer la zone (invite les civils à partir)'],
    ['R', 'Relève / repos'],
    ['J', 'Agents détachés : rejoindre l’unité'],
    ['U', 'Embarquer (puis clic sur un véhicule) / débarquer'],
  ]],
  ['Usage de la contrainte', [
    ['N', 'Sommation (2 obligatoires avant gaz / eau)'],
    ['I', 'Interpeller (puis clic sur un individu en infraction)'],
    ['P', 'Repousser la foule'],
    ['L', 'Moyens lacrymogènes (unités qualifiées, puis clic)'],
    ['T', 'Lanceur d’eau (véhicule sélectionné)'],
  ]],
  ['Véhicules', [
    ['Clic droit', 'Déplacer le véhicule sélectionné'],
    ['F', 'Prendre / quitter la conduite manuelle (ZQSD)'],
    ['B', 'Gyrophares et sirène'],
  ]],
  ['Jeu', [
    ['Espace', 'Pause active (les ordres restent possibles)'],
    ['+ / −', 'Vitesse ×0,5 à ×4'],
    ['Tab', 'Tableau de bord'],
    ['Échap', 'Annuler le mode / menu pause'],
  ]],
];

export function ControlsList({ compact }: { compact?: boolean }) {
  return (
    <div className={compact ? 'col' : 'grid3'} style={{ gap: compact ? 10 : 16 }}>
      {CONTROLS.map(([title, rows]) => (
        <div key={title} className={compact ? '' : 'card'}>
          <h2>{title}</h2>
          <table className="tbl">
            <tbody>
              {rows.map(([k, v]) => (
                <tr key={k}>
                  <td className="mono" style={{ whiteSpace: 'nowrap', color: 'var(--cyan)', fontSize: 11.5 }}>{k}</td>
                  <td>{v}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
    </div>
  );
}

export function HelpScreen() {
  const back = useApp((s) => s.back);
  return (
    <ScreenFrame title="Aide & commandes" crumb="Manuel du commandant" onBack={back}>
      <div className="col" style={{ gap: 16, maxWidth: 1300 }}>
        <div className="card">
          <h2>Principes</h2>
          <p className="dim" style={{ lineHeight: 1.6, margin: 0 }}>
            Vous commandez un dispositif de maintien de l’ordre. Votre priorité : la <b>sécurité de tous</b>. La foule est composée d’individus aux profils
            variés (pacifiques, déterminés, inquiets, agitateurs, casseurs, journalistes, passants) dont la colère et la peur se propagent. Le dialogue,
            l’occupation intelligente de l’espace et la relève des agents évitent l’escalade. La force n’est légitime qu’en dernier recours, de façon
            proportionnée, et après sommations : tout manquement est relevé dans le rapport, peut déclencher une enquête administrative et
            affecte la confiance du public, votre budget et votre carrière.
          </p>
        </div>
        <ControlsList />
        <div className="card">
          <h2>Lecture de la scène</h2>
          <p className="dim" style={{ lineHeight: 1.6, margin: 0 }}>
            Marqueur rouge au-dessus d’un individu : infraction constatée par vos agents (interpellation justifiable). Croix blanche : blessé. Zones rouges
            pointillées : périmètres à protéger. Ligne jaune : parcours déclaré du cortège. Dans le journal radio, cliquez sur un message localisé pour centrer la vue.
          </p>
        </div>
      </div>
    </ScreenFrame>
  );
}
