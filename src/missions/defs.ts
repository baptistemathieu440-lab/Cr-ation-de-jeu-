import type { MissionDef } from './types';

const R_WEST = [{ x: -124, z: 0 }, { x: -70, z: 0 }, { x: -30, z: 0 }, { x: 0, z: -8 }];
const R_EAST = [{ x: 124, z: 0 }, { x: 70, z: 0 }, { x: 30, z: 0 }, { x: 0, z: -8 }];
const R_SOUTH = [{ x: -40, z: 124 }, { x: -40, z: 30 }, { x: -40, z: 2 }, { x: -12, z: -6 }];
const R_NORTHWEST = [{ x: -100, z: -124 }, { x: -100, z: -80 }, { x: -40, z: -80 }, { x: -40, z: -4 }, { x: -6, z: -10 }];

export const MISSIONS: MissionDef[] = [
  {
    id: 'm01', index: 1, category: 'pacifique', title: 'Marche pour le climat', location: 'Boulevard de la République → Place de l’Hôtel-de-Ville',
    summary: 'Encadrer un cortège familial et festif jusqu’à la place, sans incident.',
    briefing: [
      'Un collectif d’associations organise une marche déclarée en préfecture. Environ 150 participants attendus, dont des familles.',
      'Le parcours emprunte le boulevard de la République jusqu’à la place de l’Hôtel-de-Ville, devant la Préfecture.',
      'Les renseignements ne signalent aucun groupe violent. Une présence discrète et le dialogue sont recommandés.',
      'Attention : une posture trop ferme ou un usage injustifié de la force sera très mal perçu.',
    ],
    difficulty: 1, unlockRank: 0, durationSec: 420, startHour: 14, timeScale: 0.5, weather: ['clear', 'cloudy'],
    crowd: {
      size: [120, 150], composition: { peaceful: 70, determined: 15, worried: 8, journalist: 3, hostile: 3, agitator: 1 },
      spawn: 'march', routes: [R_WEST, R_EAST, R_SOUTH], rallyPoint: { x: 0, z: -6 }, rallyRadius: 22, baseAnger: [0.05, 0.25], passersby: 30,
    },
    phases: [
      { at: 0, kind: 'gather', label: 'Rassemblement au point de départ' },
      { at: 45, kind: 'march', label: 'Défilé' },
      { at: 270, kind: 'rally', label: 'Prises de parole sur la place' },
      { at: 370, kind: 'disperse', label: 'Dispersion' },
    ],
    objectives: [
      { id: 'o1', label: 'Le cortège atteint la place', primary: true, type: 'marchArrives' },
      { id: 'o2', label: 'Aucun blessé grave parmi les civils', primary: true, type: 'maxCivInjuries', value: 0 },
      { id: 'o3', label: 'Tension moyenne inférieure à 35', primary: false, type: 'avgTensionBelow', value: 35 },
      { id: 'o4', label: 'Aucun usage de la force', primary: false, type: 'noForce' },
      { id: 'o5', label: 'Respect des procédures ≥ 85', primary: false, type: 'procedureAbove', value: 85 },
    ],
    constraints: { gasAllowed: false, maxUnits: 3, notes: ['Moyens lacrymogènes interdits', 'Manifestation déclarée : facilitez le défilé'] },
    budget: 14000, events: ['malaise', 'enfant_perdu', 'interview', 'pluie', 'appel_calme', 'coup_chaleur'], eventInterval: [45, 80],
    reward: { xp: 320, budget: 12000 }, baseTrust: 65,
  },
  {
    id: 'm02', index: 2, category: 'tension', title: 'Réforme contestée', location: 'Boulevard de la République – Préfecture',
    summary: 'Cortège intersyndical important. Des groupes radicaux sont signalés. Protégez la Préfecture.',
    briefing: [
      'Mobilisation intersyndicale contre une réforme contestée. 200 participants, ambiance revendicative.',
      'Le renseignement signale la présence probable d’individus perturbateurs cherchant l’affrontement et des dégradations de vitrines.',
      'La cour de la Préfecture ne doit en aucun cas être investie. Les commerces du boulevard doivent être protégés.',
      'Isolez les perturbateurs par des interpellations ciblées plutôt que des actions collectives. Toute action de force exige des sommations préalables.',
    ],
    difficulty: 2, unlockRank: 0, durationSec: 480, startHour: 15, timeScale: 0.5, weather: ['cloudy', 'clear', 'rain'],
    crowd: {
      size: [170, 210], composition: { peaceful: 40, determined: 30, worried: 5, hostile: 12, agitator: 6, journalist: 4 },
      spawn: 'march', routes: [R_WEST, R_EAST], rallyPoint: { x: 0, z: -14 }, rallyRadius: 20, baseAnger: [0.15, 0.45], passersby: 20,
    },
    phases: [
      { at: 0, kind: 'gather', label: 'Regroupement des cortèges' },
      { at: 40, kind: 'march', label: 'Défilé' },
      { at: 250, kind: 'rally', label: 'Rassemblement devant la Préfecture' },
      { at: 420, kind: 'disperse', label: 'Fin de manifestation' },
    ],
    objectives: [
      { id: 'o1', label: 'Aucune intrusion dans la cour de la Préfecture', primary: true, type: 'protectZone', zone: 'prefcourt', value: 0 },
      { id: 'o2', label: 'Au plus 2 blessés graves', primary: true, type: 'maxCivInjuries', value: 2 },
      { id: 'o3', label: 'Dégâts commerces < 40 %', primary: false, type: 'maxShopDamage', value: 40 },
      { id: 'o4', label: 'Interpeller au moins 3 auteurs d’infractions', primary: false, type: 'arrestOffenders', value: 3 },
      { id: 'o5', label: 'Aucune interpellation injustifiée', primary: false, type: 'noWrongArrests' },
    ],
    constraints: { gasAllowed: true, maxUnits: 4, notes: ['Moyens lacrymogènes : 2 sommations préalables', 'Protéger la Préfecture en priorité'] },
    budget: 22000, events: ['infiltration', 'rumeur', 'incendie', 'journaliste', 'malaise', 'renforts', 'panne_radio', 'appel_calme'], eventInterval: [35, 65],
    reward: { xp: 480, budget: 16000 }, baseTrust: 55,
  },
  {
    id: 'm03', index: 3, category: 'rassemblement', title: 'Veillée citoyenne', location: 'Place de l’Hôtel-de-Ville',
    summary: 'Rassemblement massif et émotif sur la place. Gérer la densité et la sécurité des personnes.',
    briefing: [
      'Après un drame qui a ému la ville, un rassemblement spontané est annoncé sur la place. Plus de 250 personnes convergent par toutes les rues.',
      'La foule est majoritairement recueillie, mais la densité et l’émotion font peser des risques de mouvements de panique.',
      'Assurez des couloirs de circulation, protégez les journalistes présents et préparez une dispersion progressive.',
    ],
    difficulty: 2, unlockRank: 1, durationSec: 450, startHour: 19, timeScale: 0.45, weather: ['clear', 'cloudy', 'fog'],
    crowd: {
      size: [220, 270], composition: { peaceful: 55, worried: 25, determined: 10, hostile: 4, agitator: 2, journalist: 4 },
      spawn: 'gather', rallyPoint: { x: 0, z: 0 }, rallyRadius: 26, baseAnger: [0.05, 0.3], passersby: 15,
    },
    phases: [
      { at: 0, kind: 'gather', label: 'Arrivée des participants' },
      { at: 150, kind: 'rally', label: 'Veillée' },
      { at: 380, kind: 'disperse', label: 'Dispersion' },
    ],
    objectives: [
      { id: 'o1', label: 'Au plus 1 blessé grave', primary: true, type: 'maxCivInjuries', value: 1 },
      { id: 'o2', label: 'La tension ne dépasse jamais 75', primary: true, type: 'tensionNeverAbove', value: 75 },
      { id: 'o3', label: 'Aucun journaliste blessé', primary: false, type: 'protectJournalists' },
      { id: 'o4', label: 'Confiance de la population ≥ 60', primary: false, type: 'trustAbove', value: 60 },
    ],
    constraints: { gasAllowed: false, maxUnits: 4, notes: ['Aucun moyen lacrymogène : risque d’écrasement'] },
    budget: 19000, events: ['malaise', 'enfant_perdu', 'rumeur', 'journaliste', 'appel_calme', 'interview', 'coup_chaleur'], eventInterval: [35, 60],
    reward: { xp: 420, budget: 14000 }, baseTrust: 60,
  },
  {
    id: 'm04', index: 4, category: 'sport', title: 'Fan zone – finale régionale', location: 'Place de l’Hôtel-de-Ville (écran géant)',
    summary: 'Supporters des deux clubs dans la fan zone. Empêcher les affrontements entre groupes.',
    briefing: [
      'La ville accueille une fan zone pour la finale. Les supporters locaux occupent la place, un groupe de supporters adverses est attendu depuis la gare (est).',
      'Des ultras des deux camps cherchent la confrontation. Maintenez les groupes séparés, sans pénaliser les familles.',
      'Le résultat du match pourrait faire basculer l’ambiance.',
    ],
    difficulty: 3, unlockRank: 1, durationSec: 480, startHour: 20, timeScale: 0.5, weather: ['clear', 'cloudy', 'rain'],
    crowd: {
      size: [150, 180], composition: { supporter: 60, peaceful: 20, hostile: 8, agitator: 4, worried: 4, journalist: 3 },
      spawn: 'fanzone', rallyPoint: { x: 0, z: 0 }, rallyRadius: 24, baseAnger: [0.1, 0.35], passersby: 20,
      counter: { size: 35, composition: { supporter: 55, hostile: 30, agitator: 15 }, at: 90 },
    },
    phases: [
      { at: 0, kind: 'rally', label: 'Avant-match' },
      { at: 400, kind: 'disperse', label: 'Fin de match – dispersion' },
    ],
    objectives: [
      { id: 'o1', label: 'Maintenir les groupes de supporters séparés', primary: true, type: 'separateGroups', value: 10 },
      { id: 'o2', label: 'Au plus 2 blessés graves', primary: true, type: 'maxCivInjuries', value: 2 },
      { id: 'o3', label: 'Dégâts commerces < 30 %', primary: false, type: 'maxShopDamage', value: 30 },
      { id: 'o4', label: 'Interpeller au moins 2 auteurs d’infractions', primary: false, type: 'arrestOffenders', value: 2 },
    ],
    constraints: { gasAllowed: true, maxUnits: 4, notes: ['Escorter le groupe adverse loin de la place', 'Sommations obligatoires avant tout usage de la force'] },
    budget: 23000, events: ['resultat_match', 'incendie', 'malaise', 'journaliste', 'panne_radio', 'renforts', 'rumeur'], eventInterval: [40, 70],
    reward: { xp: 560, budget: 18000 }, baseTrust: 55,
  },
  {
    id: 'm05', index: 5, category: 'debordements', title: 'Nuit de dégradations', location: 'Boulevard est – rue commerçante',
    summary: 'Des groupes mobiles dégradent les commerces. Rétablir l’ordre sans exposer les riverains.',
    briefing: [
      'Après une soirée tendue, plusieurs groupes mobiles s’en prennent aux vitrines du boulevard est. Des riverains et passants sont encore dans les rues.',
      'Priorité : protéger les personnes, puis les biens. Ciblez les auteurs de dégradations ; évitez toute action collective aveugle.',
      'Les pompiers peuvent être appelés pour les départs de feu.',
    ],
    difficulty: 3, unlockRank: 2, durationSec: 420, startHour: 23, timeScale: 0.5, weather: ['clear', 'fog', 'rain'],
    crowd: {
      size: [70, 90], composition: { hostile: 30, agitator: 25, worried: 15, journalist: 5, determined: 25 },
      spawn: 'riot', rallyPoint: { x: 75, z: 0 }, rallyRadius: 30, baseAnger: [0.35, 0.65], passersby: 25,
    },
    phases: [
      { at: 0, kind: 'rally', label: 'Débordements en cours' },
      { at: 360, kind: 'disperse', label: 'Retour au calme' },
    ],
    objectives: [
      { id: 'o1', label: 'Dégâts commerces < 50 %', primary: true, type: 'maxShopDamage', value: 50 },
      { id: 'o2', label: 'Au plus 2 blessés graves', primary: true, type: 'maxCivInjuries', value: 2 },
      { id: 'o3', label: 'Interpeller au moins 5 auteurs d’infractions', primary: false, type: 'arrestOffenders', value: 5 },
      { id: 'o4', label: 'Aucune interpellation injustifiée', primary: false, type: 'noWrongArrests' },
      { id: 'o5', label: 'Respect des procédures ≥ 70', primary: false, type: 'procedureAbove', value: 70 },
    ],
    constraints: { gasAllowed: true, maxUnits: 5, notes: ['Riverains présents : proportionnalité stricte'] },
    budget: 22000, events: ['incendie', 'infiltration', 'journaliste', 'panne_radio', 'renforts', 'rumeur'], eventInterval: [30, 55],
    reward: { xp: 620, budget: 20000 }, baseTrust: 45,
  },
  {
    id: 'm06', index: 6, category: 'evenement', title: 'Commémoration officielle', location: 'Place de l’Hôtel-de-Ville – tribune officielle',
    summary: 'Sécuriser une cérémonie en présence d’autorités. Protéger la tribune sans fermer la place.',
    briefing: [
      'Cérémonie de commémoration en présence du préfet et d’élus. Le public est convié sur la place.',
      'Un petit collectif a annoncé vouloir interpeller les autorités. La tribune officielle (devant la statue) doit rester inviolée.',
      'Le public est nombreux et inclut des personnes âgées : attention aux malaises.',
    ],
    difficulty: 2, unlockRank: 1, durationSec: 420, startHour: 11, timeScale: 0.4, weather: ['clear', 'cloudy'],
    crowd: {
      size: [140, 170], composition: { peaceful: 60, worried: 15, determined: 12, hostile: 5, agitator: 2, journalist: 6 },
      spawn: 'ceremony', rallyPoint: { x: 0, z: 2 }, rallyRadius: 22, baseAnger: [0.02, 0.2], passersby: 20,
    },
    phases: [
      { at: 0, kind: 'gather', label: 'Accueil du public' },
      { at: 90, kind: 'rally', label: 'Cérémonie' },
      { at: 360, kind: 'disperse', label: 'Fin de cérémonie' },
    ],
    objectives: [
      { id: 'o1', label: 'Aucune intrusion dans la tribune officielle', primary: true, type: 'protectZone', zone: 'vip', value: 0 },
      { id: 'o2', label: 'Aucun blessé grave', primary: true, type: 'maxCivInjuries', value: 0 },
      { id: 'o3', label: 'Aucun usage de la force', primary: false, type: 'noForce' },
      { id: 'o4', label: 'Confiance ≥ 65', primary: false, type: 'trustAbove', value: 65 },
    ],
    constraints: { gasAllowed: false, maxUnits: 4, notes: ['Événement familial : aucune arme intermédiaire'] },
    budget: 17000, events: ['malaise', 'enfant_perdu', 'interview', 'coup_chaleur', 'journaliste', 'pluie'], eventInterval: [35, 60],
    reward: { xp: 400, budget: 14000 }, baseTrust: 65,
  },
  {
    id: 'm07', index: 7, category: 'quartier', title: 'Tensions aux Tanneurs', location: 'Quartier des Tanneurs (sud-est)',
    summary: 'Rassemblement tendu après un contrôle qui a mal tourné. Renouer le dialogue.',
    briefing: [
      'Une rumeur sur un contrôle de police ayant mal tourné a provoqué un rassemblement de jeunes et de riverains dans le quartier des Tanneurs.',
      'La situation peut basculer. Le dialogue avec les habitants et les relais de quartier est la clé : évitez de paraître en force.',
      'Une présence trop ferme ou des interpellations injustifiées enflammeront le quartier.',
    ],
    difficulty: 3, unlockRank: 2, durationSec: 420, startHour: 18, timeScale: 0.5, weather: ['clear', 'cloudy'],
    crowd: {
      size: [80, 110], composition: { determined: 30, hostile: 25, worried: 20, peaceful: 15, agitator: 5, journalist: 5 },
      spawn: 'neighborhood', rallyPoint: { x: 72, z: 80 }, rallyRadius: 20, baseAnger: [0.3, 0.6], passersby: 20,
    },
    phases: [
      { at: 0, kind: 'rally', label: 'Rassemblement' },
      { at: 360, kind: 'disperse', label: 'Dispersion' },
    ],
    objectives: [
      { id: 'o1', label: 'Tension moyenne inférieure à 50', primary: true, type: 'avgTensionBelow', value: 50 },
      { id: 'o2', label: 'Au plus 1 blessé grave', primary: true, type: 'maxCivInjuries', value: 1 },
      { id: 'o3', label: 'Aucune interpellation injustifiée', primary: false, type: 'noWrongArrests' },
      { id: 'o4', label: 'Confiance ≥ 50', primary: false, type: 'trustAbove', value: 50 },
      { id: 'o5', label: 'Aucun usage de la force', primary: false, type: 'noForce' },
    ],
    constraints: { gasAllowed: true, maxUnits: 4, notes: ['Le recours à la force sera examiné par l’inspection'] },
    budget: 18000, events: ['rumeur', 'appel_calme', 'interview', 'journaliste', 'infiltration', 'incendie'], eventInterval: [35, 60],
    reward: { xp: 600, budget: 18000 }, baseTrust: 35,
  },
  {
    id: 'm08', index: 8, category: 'urgence', title: 'Fuite de gaz – évacuation', location: 'Place de l’Hôtel-de-Ville',
    summary: 'Une fuite de gaz menace la place. Évacuer le public vite et sans panique.',
    briefing: [
      'Une canalisation de gaz a été endommagée sous la place un jour de marché. GRDF (fictif) demande l’évacuation immédiate du périmètre.',
      'Vous devez évacuer toutes les personnes présentes sur la place avant l’échéance, sans provoquer de mouvement de panique.',
      'Utilisez l’ordre « Évacuer » : les agents orientent les personnes vers les sorties. Les plus vulnérables auront besoin d’aide.',
    ],
    difficulty: 2, unlockRank: 1, durationSec: 300, startHour: 10, timeScale: 0.3, weather: ['clear', 'cloudy', 'rain'],
    crowd: {
      size: [130, 160], composition: { passerby: 45, worried: 30, peaceful: 20, journalist: 3, hostile: 2 },
      spawn: 'scattered', rallyPoint: { x: 0, z: 0 }, rallyRadius: 30, baseAnger: [0.0, 0.15], passersby: 0,
    },
    phases: [{ at: 0, kind: 'rally', label: 'Marché en cours – évacuation' }],
    objectives: [
      { id: 'o1', label: 'Place évacuée avant la fin', primary: true, type: 'evacuateZone', zone: 'plaza', value: 3 },
      { id: 'o2', label: 'Aucun blessé grave', primary: true, type: 'maxCivInjuries', value: 0 },
      { id: 'o3', label: 'La tension ne dépasse jamais 60', primary: false, type: 'tensionNeverAbove', value: 60 },
    ],
    constraints: { gasAllowed: false, maxUnits: 4, notes: ['Zone dangereuse : aucun véhicule sur la place'] },
    budget: 12000, events: ['malaise', 'enfant_perdu', 'rumeur', 'interview'], eventInterval: [30, 50],
    reward: { xp: 380, budget: 12000 }, baseTrust: 60,
  },
  {
    id: 'm09', index: 9, category: 'protection', title: 'Siège de la Préfecture', location: 'Préfecture de Valmont',
    summary: 'Un rassemblement hostile vise la Préfecture. Tenir le périmètre pendant toute la durée.',
    briefing: [
      'Un appel à « prendre la Préfecture » circule sur les réseaux. Plusieurs centaines de personnes convergent, dont des groupes déterminés à forcer la grille.',
      'Tenez la grille et la cour, tout en laissant une issue à la foule. Les sommations sont indispensables avant toute dispersion.',
      'Des renforts peuvent être proposés par l’état-major.',
    ],
    difficulty: 4, unlockRank: 3, durationSec: 480, startHour: 17, timeScale: 0.5, weather: ['cloudy', 'rain', 'clear'],
    crowd: {
      size: [200, 240], composition: { determined: 35, hostile: 25, peaceful: 20, agitator: 10, journalist: 5, worried: 5 },
      spawn: 'siege', rallyPoint: { x: 0, z: -18 }, rallyRadius: 18, baseAnger: [0.3, 0.6], passersby: 10,
    },
    phases: [
      { at: 0, kind: 'gather', label: 'Convergence' },
      { at: 90, kind: 'rally', label: 'Rassemblement devant la grille' },
      { at: 420, kind: 'disperse', label: 'Dispersion' },
    ],
    objectives: [
      { id: 'o1', label: 'Aucune intrusion dans la cour de la Préfecture', primary: true, type: 'protectZone', zone: 'prefcourt', value: 2 },
      { id: 'o2', label: 'Au plus 3 blessés graves', primary: true, type: 'maxCivInjuries', value: 3 },
      { id: 'o3', label: 'Au plus 3 agents hors de combat', primary: false, type: 'maxOfficerInjuries', value: 3 },
      { id: 'o4', label: 'Respect des procédures ≥ 70', primary: false, type: 'procedureAbove', value: 70 },
    ],
    constraints: { gasAllowed: true, maxUnits: 6, notes: ['Sommations obligatoires', 'Laisser une issue de dispersion'] },
    budget: 30000, events: ['infiltration', 'rumeur', 'incendie', 'journaliste', 'renforts', 'panne_radio', 'appel_calme', 'malaise'], eventInterval: [30, 55],
    reward: { xp: 800, budget: 24000 }, baseTrust: 45,
  },
  {
    id: 'm10', index: 10, category: 'nocturne', title: 'Nuit du verdict', location: 'Centre-ville de Valmont',
    summary: 'Rassemblement nocturne après un verdict controversé. Visibilité réduite, tension extrême.',
    briefing: [
      'Le verdict d’un procès très médiatisé vient de tomber. Un rassemblement nocturne non déclaré se forme et marche vers la Préfecture.',
      'La nuit et la météo compliquent la lecture de la foule. Plusieurs groupes perturbateurs sont attendus.',
      'Vous disposez de l’ensemble de vos moyens. Chaque décision sera scrutée par la presse et l’inspection.',
    ],
    difficulty: 5, unlockRank: 4, durationSec: 540, startHour: 22, timeScale: 0.45, weather: ['fog', 'rain', 'clear'],
    crowd: {
      size: [230, 280], composition: { determined: 30, peaceful: 25, hostile: 20, agitator: 10, worried: 8, journalist: 7 },
      spawn: 'march', routes: [R_WEST, R_NORTHWEST, R_EAST], rallyPoint: { x: 0, z: -14 }, rallyRadius: 22, baseAnger: [0.35, 0.65], passersby: 10,
      counter: { size: 25, composition: { hostile: 60, agitator: 40 }, at: 200 },
    },
    phases: [
      { at: 0, kind: 'gather', label: 'Regroupement' },
      { at: 40, kind: 'march', label: 'Marche nocturne' },
      { at: 260, kind: 'rally', label: 'Rassemblement devant la Préfecture' },
      { at: 470, kind: 'disperse', label: 'Dispersion' },
    ],
    objectives: [
      { id: 'o1', label: 'Aucune intrusion dans la cour de la Préfecture', primary: true, type: 'protectZone', zone: 'prefcourt', value: 0 },
      { id: 'o2', label: 'Au plus 3 blessés graves', primary: true, type: 'maxCivInjuries', value: 3 },
      { id: 'o3', label: 'Dégâts commerces < 40 %', primary: false, type: 'maxShopDamage', value: 40 },
      { id: 'o4', label: 'Aucune interpellation injustifiée', primary: false, type: 'noWrongArrests' },
      { id: 'o5', label: 'Rester dans le budget', primary: false, type: 'withinBudget' },
    ],
    constraints: { gasAllowed: true, maxUnits: 6, notes: ['Visibilité réduite', 'Sommations obligatoires'] },
    budget: 34000, events: ['infiltration', 'rumeur', 'incendie', 'journaliste', 'renforts', 'panne_radio', 'malaise', 'contre_manif', 'pluie'], eventInterval: [28, 50],
    reward: { xp: 1000, budget: 30000 }, baseTrust: 40,
  },
];

export const missionById = (id: string) => MISSIONS.find((m) => m.id === id);
