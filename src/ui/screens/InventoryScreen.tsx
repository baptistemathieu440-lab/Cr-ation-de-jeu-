import { useState } from 'react';
import { EQUIPMENT_LIST, EQUIPMENT, type EquipmentId } from '../../data/equipment';
import { CAREER_RANKS, rankForXp } from '../../data/ranks';
import { UNIT_TEMPLATES } from '../../data/units';
import { useApp } from '../../store/appStore';
import { ScreenFrame, formatMoneyShort } from '../components/common';

export function InventoryScreen() {
  const { profile, updateProfile } = useApp();
  const [unitId, setUnitId] = useState('alpha');
  if (!profile) return null;
  const rank = rankForXp(profile.xp);
  const unitRec = profile.units.find((u) => u.id === unitId);
  const members = profile.personnel.filter((p) => p.unitId === unitId).length;
  // dotation totale requise par équipement (toutes unités)
  const required = (eid: EquipmentId) =>
    profile.units.reduce((s, u) => s + (u.loadout.includes(eid) ? profile.personnel.filter((p) => p.unitId === u.id).length : 0), 0);

  const buy = (eid: EquipmentId, n: number) => updateProfile((p) => {
    const cost = EQUIPMENT[eid].price * n;
    if (p.budget < cost) return;
    p.budget -= cost;
    p.stock[eid] = (p.stock[eid] ?? 0) + n;
  });
  const toggle = (eid: EquipmentId) => updateProfile((p) => {
    const u = p.units.find((x) => x.id === unitId);
    if (!u) return;
    if (u.loadout.includes(eid)) u.loadout = u.loadout.filter((e) => e !== eid);
    else u.loadout.push(eid);
  });

  return (
    <ScreenFrame title="Armurerie & équipement" crumb="Stocks et dotations">
      <div style={{ display: 'grid', gridTemplateColumns: '1.5fr 1fr', gap: 16, maxWidth: 1400 }}>
        <div className="card" style={{ padding: 0 }}>
          <table className="tbl">
            <thead><tr><th>Équipement</th><th>Effet</th><th>Stock</th><th>Dotation</th><th>Prix</th><th></th></tr></thead>
            <tbody>
              {EQUIPMENT_LIST.map((e) => {
                const lk = e.minRank > rank.id;
                const req = e.consumable ? 0 : required(e.id);
                const stock = profile.stock[e.id] ?? 0;
                return (
                  <tr key={e.id}>
                    <td><b>{e.name}</b><div className="dimmer" style={{ fontSize: 11 }}>{e.regulation}</div></td>
                    <td className="dim" style={{ fontSize: 12 }}>{e.effect}</td>
                    <td className={`mono ${!e.consumable && stock < req ? 'red' : ''}`}>{stock}</td>
                    <td className="mono dim">{e.consumable ? '—' : req}</td>
                    <td className="mono dim">{formatMoneyShort(e.price)}</td>
                    <td>
                      {lk ? <span className="chip">🔒 {CAREER_RANKS[e.minRank].short}</span> : (
                        <div className="row">
                          <button className="btn small" disabled={profile.budget < e.price} onClick={() => buy(e.id, 1)}>+1</button>
                          <button className="btn small" disabled={profile.budget < e.price * 5} onClick={() => buy(e.id, 5)}>+5</button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="card col">
          <h2>Dotation par unité</h2>
          <select className="input" value={unitId} onChange={(e) => setUnitId(e.target.value)}>
            {UNIT_TEMPLATES.filter((t) => profile.units.some((u) => u.id === t.id)).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
          <span className="dim" style={{ fontSize: 12 }}>{members} agents. La dotation s’applique à chaque agent de l’unité ; le stock doit couvrir l’ensemble des dotations.</span>
          {EQUIPMENT_LIST.filter((e) => !e.consumable).map((e) => {
            const on = unitRec?.loadout.includes(e.id);
            const stock = profile.stock[e.id] ?? 0;
            const short = !on && stock < required(e.id) + members;
            return (
              <div key={e.id} className={`deploy-item ${on ? 'on' : ''} ${short ? 'disabled' : ''}`} onClick={() => (on || !short) && toggle(e.id)}>
                <div className="col grow" style={{ gap: 1 }}>
                  <b style={{ fontSize: 13 }}>{e.name}</b>
                  <span className="dimmer" style={{ fontSize: 11 }}>{e.effect}{short ? ' · stock insuffisant' : ''}</span>
                </div>
                <input type="checkbox" readOnly checked={!!on} />
              </div>
            );
          })}
          <div className="sep" />
          <span className="dim" style={{ fontSize: 12 }}>
            Les moyens lacrymogènes sont des consommables : chaque lot acheté = un emploi en opération. Leur emploi exige une unité qualifiée,
            l’autorisation de la hiérarchie pour la mission et deux sommations préalables.
          </span>
        </div>
      </div>
    </ScreenFrame>
  );
}
