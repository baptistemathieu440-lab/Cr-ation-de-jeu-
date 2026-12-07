import type { SquadAction, SquadMode } from '../shared/protocol';
import { sfx } from './audio';
import { session } from './session';
import { useStore } from './store';

/** Actions de jeu partagées par la barre d'actions (React) et les raccourcis clavier (Phaser). */
export function mySquads() {
  const s = useStore.getState();
  return (s.hud?.squads ?? []).filter((q) => q.owner === s.myId);
}
export function myVehicles() {
  const s = useStore.getState();
  return (s.hud?.vehicles ?? []).filter((v) => v.owner === s.myId);
}

export function setMode(mode: SquadMode) {
  const ids = useStore.getState().selSquads;
  if (!ids.length) return;
  session.send({ t: 'mode', squads: ids, mode });
  sfx('order');
}
export function setAction(action: SquadAction) {
  const ids = useStore.getState().selSquads;
  if (!ids.length) return;
  session.send({ t: 'action', squads: ids, action });
  sfx('order');
}
export function toggleArrest() {
  const s = useStore.getState();
  if (!s.selSquads.length) return s.toast('Sélectionnez d’abord une escouade.', 'info');
  useStore.setState({ arrestMode: !s.arrestMode });
  sfx('click');
}
export function siren() {
  for (const v of useStore.getState().selVehicles) session.send({ t: 'siren', vehicle: v });
  sfx('order');
}
export function spray() {
  for (const v of useStore.getState().selVehicles) session.send({ t: 'spray', vehicle: v });
  sfx('order');
}
export function selectAll() {
  useStore.getState().select(mySquads().map((q) => q.id), myVehicles().map((v) => v.id));
  sfx('select');
}
export function selectIndex(i: number) {
  const q = mySquads()[i];
  if (q) {
    useStore.getState().select([q.id], []);
    sfx('select');
  }
}
