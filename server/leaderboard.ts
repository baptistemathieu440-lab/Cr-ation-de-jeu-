import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import type { LeaderboardEntry } from '../src/shared/protocol';
import { MISSIONS } from '../src/shared/missions';

/** Classement persistant (fichier JSON) : 10 meilleurs scores par mission. */
export class Leaderboard {
  private entries: LeaderboardEntry[] = [];

  constructor(private file: string | null) {
    if (!file) return;
    try {
      this.entries = JSON.parse(readFileSync(file, 'utf8'));
    } catch {
      this.entries = [];
    }
  }

  add(e: LeaderboardEntry) {
    if (!MISSIONS.some((m) => m.id === e.missionId)) return;
    this.entries.push(e);
    const kept: LeaderboardEntry[] = [];
    for (const m of MISSIONS) kept.push(...this.entries.filter((x) => x.missionId === m.id).sort((a, b) => b.score - a.score).slice(0, 10));
    this.entries = kept;
    this.save();
  }

  all() {
    return this.entries;
  }

  private save() {
    if (!this.file) return;
    try {
      mkdirSync(dirname(this.file), { recursive: true });
      writeFileSync(this.file, JSON.stringify(this.entries));
    } catch (err) {
      console.warn('Classement non sauvegardé :', err);
    }
  }
}
