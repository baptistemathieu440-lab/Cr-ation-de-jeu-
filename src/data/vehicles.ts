export type VehicleTypeId = 'van' | 'command' | 'medic' | 'logistics' | 'water';

export interface VehicleDef {
  id: VehicleTypeId;
  name: string;
  short: string;
  length: number;
  width: number;
  height: number;
  maxSpeed: number; // m/s
  accel: number;
  consumption: number; // L/100 km
  capacity: number; // passagers
  detaineeCapacity: number;
  costPerHour: number;
  price: number;
  minRank: number;
  role: string;
  color: number;
  stripe: number;
}

export const VEHICLES: Record<VehicleTypeId, VehicleDef> = {
  van: {
    id: 'van', name: 'Fourgon de transport', short: 'FTP', length: 5.6, width: 2.1, height: 2.6, maxSpeed: 13, accel: 3.2,
    consumption: 14, capacity: 9, detaineeCapacity: 6, costPerHour: 45, price: 48000, minRank: 0,
    role: 'Transport d’une section, conduite des personnes interpellées.', color: 0x1d2b4f, stripe: 0xd9d9d9,
  },
  command: {
    id: 'command', name: 'Véhicule de commandement', short: 'VPC', length: 5.0, width: 2.0, height: 2.3, maxSpeed: 15, accel: 3.8,
    consumption: 11, capacity: 4, detaineeCapacity: 0, costPerHour: 60, price: 65000, minRank: 0,
    role: 'Poste de commandement mobile : haut-parleur (sommations portée 70 m), coordination radio.', color: 0x2a2f38, stripe: 0x3b6fd8,
  },
  medic: {
    id: 'medic', name: 'Véhicule de secours (VSAV)', short: 'VSAV', length: 5.8, width: 2.2, height: 2.8, maxSpeed: 14, accel: 3.4,
    consumption: 15, capacity: 2, detaineeCapacity: 0, costPerHour: 70, price: 80000, minRank: 0,
    role: 'Évacuation des blessés (civils et agents).', color: 0xc62a2a, stripe: 0xf2f2f2,
  },
  logistics: {
    id: 'logistics', name: 'Camion logistique', short: 'LOG', length: 7.2, width: 2.4, height: 3.2, maxSpeed: 11, accel: 2.4,
    consumption: 22, capacity: 2, detaineeCapacity: 0, costPerHour: 55, price: 55000, minRank: 1,
    role: 'Point de ravitaillement : récupération de la fatigue ×2 à proximité, réassort des consommables.', color: 0x39424e, stripe: 0xe0b43a,
  },
  water: {
    id: 'water', name: 'Camion lanceur d’eau', short: 'LE', length: 8.4, width: 2.5, height: 3.4, maxSpeed: 9, accel: 1.8,
    consumption: 30, capacity: 2, detaineeCapacity: 0, costPerHour: 140, price: 210000, minRank: 3,
    role: 'Dispersion à distance (cône de 25 m). Soumis aux mêmes règles que tout usage de la force.', color: 0x2c3a52, stripe: 0xd9d9d9,
  },
};
export const VEHICLE_LIST = Object.values(VEHICLES);
