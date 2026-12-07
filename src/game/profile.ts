import { Rng, randomSeed } from '../core/rng';
import { FIRST_NAMES_F, FIRST_NAMES_M, LAST_NAMES } from '../data/names';
import { OFFICER_GRADES, SPECIALTIES, type SpecialtyId } from '../data/ranks';
import type { EquipmentId } from '../data/equipment';
import { UNIT_TEMPLATES, type TrainingId } from '../data/units';
import type { VehicleTypeId } from '../data/vehicles';
import { VEHICLES } from '../data/vehicles';
import type { MissionReport } from '../missions/report';

/** Données persistantes de carrière (sauvegarde locale versionnée). */
export const SAVE_VERSION = 1;

export interface PersonnelRecord {
  id: string;
  name: string;
  female: boolean;
  matricule: string;
  grade: string;
  specialty: SpecialtyId;
  experience: number;
  discipline: number;
  fatigue: number;
  health: number;
  unavailable: number; // missions d’indisponibilité restantes
  unitId: string;
  isLeader: boolean;
  missions: number;
  arrests: number;
  faults: number;
  commendations: number;
  history: string[];
}

export interface UnitRecord {
  id: string;
  trainings: TrainingId[];
  loadout: EquipmentId[];
}

export interface FleetRecord {
  id: string;
  type: VehicleTypeId;
  name: string;
  condition: number;
  fuel: number;
  odometer: number;
}

export interface Profile {
  version: number;
  commander: string;
  createdAt: number;
  xp: number;
  budget: number;
  reputation: number;
  difficulty: 'facile' | 'normal' | 'realiste';
  personnel: PersonnelRecord[];
  units: UnitRecord[];
  fleet: FleetRecord[];
  stock: Record<EquipmentId, number>;
  history: MissionReport[];
  sanctions: string[];
  commendations: string[];
  nextPersonnelId: number;
}

const SPEC_IDS = Object.keys(SPECIALTIES) as SpecialtyId[];

export function makeRecruit(rng: Rng, id: number, unitId: string, kind: string, leader: boolean): PersonnelRecord {
  const female = rng.chance(0.3);
  const first = female ? rng.pick(FIRST_NAMES_F) : rng.pick(FIRST_NAMES_M);
  const last = rng.pick(LAST_NAMES);
  let specialty: SpecialtyId = rng.weighted(SPEC_IDS, [6, 2, 1, 2, 1, 1]);
  if (kind === 'mediation') specialty = rng.chance(0.75) ? 'mediation' : 'secours';
  if (kind === 'bri') specialty = rng.chance(0.7) ? 'interpellation' : 'mo';
  const exp = leader ? rng.range(45, 75) : rng.range(5, 45);
  const gradeIdx = leader ? rng.int(3, 5) : Math.min(2, Math.floor(exp / 18));
  return {
    id: `P${id}`,
    name: `${first} ${last}`,
    female,
    matricule: `${rng.pick(['MO', 'CR', 'DO'])}-${rng.int(10000, 99999)}`,
    grade: OFFICER_GRADES[gradeIdx],
    specialty,
    experience: Math.round(exp),
    discipline: Math.round(rng.range(45, 85) + (leader ? 10 : 0)),
    fatigue: 0,
    health: 100,
    unavailable: 0,
    unitId,
    isLeader: leader,
    missions: leader ? rng.int(30, 120) : rng.int(0, 40),
    arrests: 0,
    faults: 0,
    commendations: 0,
    history: [`Affecté(e) à ${UNIT_TEMPLATES.find((u) => u.id === unitId)?.name ?? unitId}.`],
  };
}

export function newProfile(commander: string, difficulty: Profile['difficulty']): Profile {
  const rng = new Rng(randomSeed());
  let pid = 1;
  const personnel: PersonnelRecord[] = [];
  const units: UnitRecord[] = [];
  for (const t of UNIT_TEMPLATES) {
    units.push({ id: t.id, trainings: [], loadout: [...t.defaultLoadout] });
    for (let i = 0; i < t.size; i++) personnel.push(makeRecruit(rng, pid++, t.id, t.kind, i === 0));
  }
  const fleet: FleetRecord[] = [];
  const addV = (type: VehicleTypeId, n: number) => {
    for (let i = 0; i < n; i++) {
      fleet.push({ id: `V${fleet.length + 1}`, type, name: `${VEHICLES[type].short}-${String(fleet.length + 11).padStart(2, '0')}`, condition: 100, fuel: 80, odometer: rng.int(8000, 60000) });
    }
  };
  addV('van', 3);
  addV('command', 1);
  addV('medic', 1);
  const budget = difficulty === 'facile' ? 90000 : difficulty === 'normal' ? 65000 : 45000;
  return {
    version: SAVE_VERSION,
    commander,
    createdAt: Date.now(),
    xp: 0,
    budget,
    reputation: 50,
    difficulty,
    personnel,
    units,
    fleet,
    stock: { casque: 60, bouclier: 50, protections: 50, masque: 12, camera: 10, trousse: 8, megaphone: 4, grenades: 0 },
    history: [],
    sanctions: [],
    commendations: [],
    nextPersonnelId: pid,
  };
}
