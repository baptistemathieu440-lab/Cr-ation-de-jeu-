import type { GameResult, LeaderboardEntry } from '../shared/protocol';
import { MISSIONS } from '../shared/missions';

/** Progression légère, stockée dans le navigateur : XP, niveaux, records, succès. */
export interface Progress {
  xp: number;
  games: number;
  wins: number;
  best: Record<string, { score: number; stars: number }>;
  achievements: string[];
  local: LeaderboardEntry[];
}

export const ACHIEVEMENTS: { id: string; icon: string; title: string; desc: string }[] = [
  { id: 'bapteme', icon: '🎖️', title: 'Baptême du feu', desc: 'Terminer une première mission.' },
  { id: 'victoire', icon: '🏆', title: 'Mission accomplie', desc: 'Réussir une mission.' },
  { id: 'parfait', icon: '⭐', title: 'Opération parfaite', desc: 'Obtenir 3 étoiles.' },
  { id: 'zen', icon: '🧘', title: 'Zen absolu', desc: 'Finir une mission sans que la tension dépasse 40.' },
  { id: 'chasseur', icon: '🚓', title: 'Chasseur de casseurs', desc: 'Faire 5 interpellations justifiées en une partie.' },
  { id: 'diplomate', icon: '💬', title: 'Diplomate', desc: 'Calmer la foule pendant 60 secondes en une partie.' },
  { id: 'banane', icon: '🍌', title: 'Bananagate', desc: 'Interpeller le manifestant déguisé en banane… oups.' },
  { id: 'chien', icon: '🐶', title: 'Ami des bêtes', desc: 'Retrouver le chien perdu.' },
  { id: 'pizza', icon: '🍕', title: 'Livraison express', desc: 'Escorter le livreur de pizza jusqu’au bout.' },
  { id: 'equipe', icon: '🤝', title: 'Esprit d’équipe', desc: 'Finir une partie à 3 joueurs ou plus.' },
  { id: 'toutes', icon: '🗺️', title: 'Tour de la ville', desc: 'Réussir les 5 missions.' },
  { id: 'emeute', icon: '🔥', title: 'Ça a dégénéré', desc: 'Perdre une mission à cause d’une émeute.' },
];

export const TITLES = ['Stagiaire', 'Gardien de la paix', 'Brigadier', 'Brigadier-chef', 'Major', 'Lieutenant', 'Capitaine', 'Commandant', 'Commissaire', 'Préfet de police'];

const KEY = 'crisis-command-progress-v2';

export function loadProgress(): Progress {
  try {
    const p = JSON.parse(localStorage.getItem(KEY) ?? '');
    if (p && typeof p.xp === 'number') return { xp: 0, games: 0, wins: 0, best: {}, achievements: [], local: [], ...p };
  } catch {
    /* rien */
  }
  return { xp: 0, games: 0, wins: 0, best: {}, achievements: [], local: [] };
}

export function saveProgress(p: Progress) {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    /* stockage indisponible : progression de session uniquement */
  }
}

export function levelOf(xp: number) {
  const level = Math.floor(Math.sqrt(xp / 150)) + 1;
  const cur = (level - 1) ** 2 * 150;
  const next = level ** 2 * 150;
  return { level, title: TITLES[Math.min(TITLES.length - 1, level - 1)], into: xp - cur, need: next - cur };
}

/** Applique un résultat de partie ; renvoie l'XP gagnée et les nouveaux succès */
export function applyResult(p: Progress, r: GameResult, myId: string, myName: string): { xp: number; unlocked: string[] } {
  const me = r.players.find((x) => x.id === myId);
  const xp = Math.round(50 + r.score / 10 + (r.success ? 100 : 0) + r.stars * 40);
  p.xp += xp;
  p.games++;
  if (r.success) p.wins++;
  const b = p.best[r.missionId];
  if (!b || r.score > b.score) p.best[r.missionId] = { score: r.score, stars: Math.max(r.stars, b?.stars ?? 0) };
  else b.stars = Math.max(b.stars, r.stars);
  p.local.push({ missionId: r.missionId, score: r.score, stars: r.stars, players: r.players.map((x) => x.name), mode: r.solo ? 'solo' : 'multi', date: Date.now() });
  p.local = p.local.sort((a, c) => c.score - a.score).slice(0, 50);
  const got = new Set(p.achievements);
  const unlocked: string[] = [];
  const give = (id: string) => {
    if (!got.has(id)) {
      got.add(id);
      unlocked.push(id);
    }
  };
  give('bapteme');
  if (r.success) give('victoire');
  if (r.stars === 3) give('parfait');
  if (r.success && r.stats.maxTension <= 40) give('zen');
  if (me && me.arrests >= 5) give('chasseur');
  if (me && me.calmSeconds >= 60) give('diplomate');
  for (const badge of me?.badges ?? []) if (['banane', 'chien', 'pizza'].includes(badge)) give(badge);
  if (r.players.length >= 3) give('equipe');
  if (!r.success && r.reason.startsWith('Émeute')) give('emeute');
  if (MISSIONS.every((m) => (p.best[m.id]?.stars ?? 0) > 0)) give('toutes');
  p.achievements = [...got];
  void myName;
  return { xp, unlocked };
}
