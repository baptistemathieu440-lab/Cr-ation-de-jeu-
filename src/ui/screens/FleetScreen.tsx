import { CAREER_RANKS, rankForXp } from '../../data/ranks';
import { VEHICLE_LIST, VEHICLES } from '../../data/vehicles';
import { useApp } from '../../store/appStore';
import { Bar, ScreenFrame, formatMoneyShort } from '../components/common';

const REPAIR_PER_PT = 90;
const FUEL_PER_PT = 7;

export function FleetScreen() {
  const { profile, updateProfile } = useApp();
  if (!profile) return null;
  const rank = rankForXp(profile.xp);
  const repairCost = (c: number) => Math.round((100 - c) * REPAIR_PER_PT);
  const fuelCost = (f: number) => Math.round((100 - f) * FUEL_PER_PT);
  const repair = (id: string) => updateProfile((p) => {
    const v = p.fleet.find((x) => x.id === id);
    if (!v) return;
    const c = repairCost(v.condition);
    if (p.budget < c) return;
    p.budget -= c;
    v.condition = 100;
  });
  const refuel = (id: string) => updateProfile((p) => {
    const v = p.fleet.find((x) => x.id === id);
    if (!v) return;
    const c = fuelCost(v.fuel);
    if (p.budget < c) return;
    p.budget -= c;
    v.fuel = 100;
  });
  const serviceAll = () => updateProfile((p) => {
    for (const v of p.fleet) {
      const c = repairCost(v.condition) + fuelCost(v.fuel);
      if (p.budget < c) continue;
      p.budget -= c;
      v.condition = 100;
      v.fuel = 100;
    }
  });
  const buy = (type: keyof typeof VEHICLES) => updateProfile((p) => {
    const def = VEHICLES[type];
    if (p.budget < def.price) return;
    p.budget -= def.price;
    p.fleet.push({ id: `V${Date.now() % 100000}${p.fleet.length}`, type, name: `${def.short}-${String(p.fleet.length + 11).padStart(2, '0')}`, condition: 100, fuel: 100, odometer: 0 });
  });
  const sell = (id: string) => updateProfile((p) => {
    const v = p.fleet.find((x) => x.id === id);
    if (!v) return;
    p.budget += Math.round(VEHICLES[v.type].price * 0.35 * (v.condition / 100));
    p.fleet = p.fleet.filter((x) => x.id !== id);
  });
  const total = profile.fleet.reduce((s, v) => s + repairCost(v.condition) + fuelCost(v.fuel), 0);
  return (
    <ScreenFrame title="Parc de véhicules" crumb={`${profile.fleet.length} véhicules`} actions={<button className="btn" disabled={total === 0} onClick={serviceAll}>Révision générale ({formatMoneyShort(total)})</button>}>
      <div className="col" style={{ gap: 16, maxWidth: 1300 }}>
        <div className="card" style={{ padding: 0 }}>
          <table className="tbl">
            <thead><tr><th>Immat.</th><th>Type</th><th>État</th><th>Carburant</th><th>Kilométrage</th><th>Coût horaire</th><th></th></tr></thead>
            <tbody>
              {profile.fleet.map((v) => {
                const def = VEHICLES[v.type];
                return (
                  <tr key={v.id}>
                    <td className="mono"><b>{v.name}</b></td>
                    <td>{def.name}</td>
                    <td style={{ width: 140 }}><div className="row"><span className="mono" style={{ width: 34 }}>{Math.round(v.condition)}%</span><div className="grow"><Bar value={v.condition} /></div></div></td>
                    <td style={{ width: 140 }}><div className="row"><span className="mono" style={{ width: 34 }}>{Math.round(v.fuel)}%</span><div className="grow"><Bar value={v.fuel} /></div></div></td>
                    <td className="mono dim">{Math.round(v.odometer).toLocaleString('fr-FR')} km</td>
                    <td className="mono dim">{def.costPerHour} €/h</td>
                    <td>
                      <div className="row" style={{ justifyContent: 'flex-end' }}>
                        <button className="btn small" disabled={v.condition >= 100 || profile.budget < repairCost(v.condition)} onClick={() => repair(v.id)}>Réparer {v.condition < 100 ? `(${formatMoneyShort(repairCost(v.condition))})` : ''}</button>
                        <button className="btn small" disabled={v.fuel >= 100 || profile.budget < fuelCost(v.fuel)} onClick={() => refuel(v.id)}>Plein {v.fuel < 100 ? `(${formatMoneyShort(fuelCost(v.fuel))})` : ''}</button>
                        <button className="btn small ghost" onClick={() => sell(v.id)} title="Revente (35 % du prix × état)">Réformer</button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <h2>Acquisitions</h2>
        <div className="grid3">
          {VEHICLE_LIST.map((d) => {
            const lk = d.minRank > rank.id;
            return (
              <div key={d.id} className="card col" style={{ opacity: lk ? 0.6 : 1 }}>
                <div className="row"><b>{d.name}</b><span className="spacer" /><span className="mono dim">{d.short}</span></div>
                <span className="dim" style={{ fontSize: 12 }}>{d.role}</span>
                <div className="kv" style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '2px 12px', fontSize: 12 }}>
                  <span className="dimmer">Vitesse max</span><span>{Math.round(d.maxSpeed * 3.6)} km/h</span>
                  <span className="dimmer">Places</span><span>{d.capacity}{d.detaineeCapacity ? ` + ${d.detaineeCapacity} interpellés` : ''}</span>
                  <span className="dimmer">Consommation</span><span>{d.consumption} L/100 km</span>
                  <span className="dimmer">Coût d’engagement</span><span>{d.costPerHour} €/h</span>
                </div>
                {lk ? <span className="chip">🔒 {CAREER_RANKS[d.minRank].title}</span> : (
                  <button className="btn small primary" disabled={profile.budget < d.price} onClick={() => buy(d.id)}>Acquérir – {formatMoneyShort(d.price)}</button>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </ScreenFrame>
  );
}
