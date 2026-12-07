import { useMemo, useState } from 'react';
import { randomSeed } from '../../core/rng';
import { CAREER_RANKS, rankForXp } from '../../data/ranks';
import { UNIT_TEMPLATES } from '../../data/units';
import { VEHICLES } from '../../data/vehicles';
import { MISSIONS } from '../../missions/defs';
import { CATEGORY_LABELS, type MissionDef } from '../../missions/types';
import { WEATHER_LABELS, type Weather } from '../../sim/types';
import { useApp } from '../../store/appStore';
import { Bar, ScreenFrame, Stars, formatMoneyShort } from '../components/common';

function fmtHour(h: number) {
  const hh = Math.floor(h) % 24;
  const mm = Math.round((h - Math.floor(h)) * 60);
  return `${String(hh).padStart(2, '0')}h${String(mm).padStart(2, '0')}`;
}

/** Estimation identique à la formule du directeur de mission (hors carburant et extras) */
export function estimateCost(m: MissionDef, unitIds: string[], vehicleIds: string[], fleet: { id: string; type: keyof typeof VEHICLES }[]) {
  const hours = (m.durationSec * m.timeScale) / 60;
  let fixed = 300;
  let hourly = 100;
  for (const id of unitIds) {
    const t = UNIT_TEMPLATES.find((u) => u.id === id);
    if (!t) continue;
    fixed += 1200;
    hourly += t.costPerHour;
  }
  for (const id of vehicleIds) {
    const v = fleet.find((f) => f.id === id);
    if (!v) continue;
    fixed += 300;
    hourly += VEHICLES[v.type].costPerHour;
  }
  return Math.round(fixed + hourly * hours);
}

export function MissionSelect() {
  const { profile, go, setSetup } = useApp();
  const rank = rankForXp(profile?.xp ?? 0);
  const [sel, setSel] = useState<string>(() => {
    const done = new Set(profile?.history.filter((h) => h.success).map((h) => h.missionId));
    return MISSIONS.find((m) => m.unlockRank <= rank.id && !done.has(m.id))?.id ?? 'm01';
  });
  const mission = MISSIONS.find((m) => m.id === sel)!;
  const locked = mission.unlockRank > rank.id;

  const availableUnits = useMemo(
    () =>
      UNIT_TEMPLATES.map((t) => {
        const members = profile?.personnel.filter((p) => p.unitId === t.id) ?? [];
        const ready = members.filter((p) => p.unavailable <= 0).length;
        return { t, members: members.length, ready, unlocked: t.minRank <= rank.id && !!profile?.units.find((u) => u.id === t.id) };
      }),
    [profile, rank.id],
  );
  const [units, setUnits] = useState<string[]>(() => ['alpha', 'bravo', 'med']);
  const [vehicles, setVehicles] = useState<string[]>(() => profile?.fleet.filter((f) => f.condition >= 20 && f.fuel >= 10).map((f) => f.id) ?? []);
  const [weather, setWeather] = useState<Weather | 'random'>('random');

  if (!profile) return null;
  const maxUnits = mission.constraints.maxUnits;
  const effUnits = units.filter((u) => availableUnits.find((a) => a.t.id === u && a.unlocked && a.ready > 0)).slice(0, maxUnits);
  const cost = estimateCost(mission, effUnits, vehicles, profile.fleet);
  const best = profile.history.filter((h) => h.missionId === mission.id).sort((a, b) => b.score - a.score)[0];

  const toggleUnit = (id: string) => {
    if (units.includes(id)) setUnits(units.filter((u) => u !== id));
    else if (effUnits.length < maxUnits) setUnits([...units, id]);
  };
  const toggleVeh = (id: string) => setVehicles(vehicles.includes(id) ? vehicles.filter((v) => v !== id) : [...vehicles, id]);

  const launch = () => {
    const w: Weather = weather === 'random' ? mission.weather[Math.floor(Math.random() * mission.weather.length)] : weather;
    setSetup({ missionId: mission.id, deployment: { unitIds: effUnits, vehicleIds: vehicles }, weather: w, seed: randomSeed() });
    go('loading');
  };

  return (
    <ScreenFrame title="Opérations" crumb={`${rank.title} · ${profile.commander}`}>
      <div className="missions">
        <div className="mission-list">
          {MISSIONS.map((m) => {
            const lk = m.unlockRank > rank.id;
            const done = profile.history.filter((h) => h.missionId === m.id && h.success).sort((a, b) => b.score - a.score)[0];
            return (
              <button key={m.id} className={`mission ${m.id === sel ? 'sel' : ''} ${lk ? 'locked' : ''}`} onClick={() => setSel(m.id)}>
                <div className="row">
                  <span className="c">{String(m.index).padStart(2, '0')} · {CATEGORY_LABELS[m.category]}</span>
                  <span className="spacer" />
                  {done && <span className="chip green">{done.grade}</span>}
                  {lk && <span className="chip">🔒 {CAREER_RANKS[m.unlockRank].short}</span>}
                </div>
                <span className="t">{m.title}</span>
                <div className="row">
                  <Stars n={m.difficulty} />
                  <span className="dimmer" style={{ fontSize: 11 }}>{fmtHour(m.startHour)} · {Math.round(m.durationSec / 60)} min</span>
                </div>
              </button>
            );
          })}
        </div>
        <div className="col" style={{ overflow: 'auto', gap: 14 }}>
          <div className="card briefing">
            <div className="row" style={{ alignItems: 'flex-start' }}>
              <div className="col grow" style={{ gap: 4 }}>
                <span className="dimmer upper" style={{ fontSize: 11 }}>{CATEGORY_LABELS[mission.category]} · {mission.location}</span>
                <h3 style={{ fontSize: 22 }}>{mission.title}</h3>
                <p style={{ color: 'var(--txt)' }}>{mission.summary}</p>
              </div>
              <div className="col" style={{ alignItems: 'flex-end', gap: 4 }}>
                <Stars n={mission.difficulty} />
                <span className="chip">Début {fmtHour(mission.startHour)}</span>
                {best && <span className="chip green">Meilleure note : {best.grade} ({best.score})</span>}
              </div>
            </div>
            <div className="sep" />
            <h2>Briefing</h2>
            {mission.briefing.map((b, i) => <p key={i}>{b}</p>)}
            <div className="grid2" style={{ marginTop: 10 }}>
              <div>
                <h2>Objectifs</h2>
                {mission.objectives.map((o) => (
                  <div key={o.id} className={`obj ${o.primary ? 'primary' : ''}`}>
                    <span className="ic" style={{ color: o.primary ? 'var(--red)' : 'var(--txt3)' }}>{o.primary ? '◆' : '◇'}</span>
                    <span className="l">{o.label}{o.primary ? '' : ' (secondaire)'}</span>
                  </div>
                ))}
              </div>
              <div>
                <h2>Contraintes</h2>
                {mission.constraints.notes.map((n, i) => <div key={i} className="obj"><span className="ic amber">!</span><span>{n}</span></div>)}
                <div className="obj"><span className="ic amber">!</span><span>{maxUnits} unité(s) maximum engagée(s)</span></div>
                <div className="obj"><span className="ic amber">!</span><span>Budget alloué : {formatMoneyShort(mission.budget)}</span></div>
                <div className="obj"><span className="ic green">+</span><span>Récompense : {mission.reward.xp} XP · {formatMoneyShort(mission.reward.budget)}</span></div>
              </div>
            </div>
          </div>

          <div className="grid2">
            <div className="card col">
              <h2>Unités engagées ({effUnits.length}/{maxUnits})</h2>
              {availableUnits.map(({ t, members, ready, unlocked }) => {
                const on = effUnits.includes(t.id);
                const dis = !unlocked || ready === 0 || (!on && effUnits.length >= maxUnits);
                return (
                  <div key={t.id} className={`deploy-item ${on ? 'on' : ''} ${dis && !on ? 'disabled' : ''}`} onClick={() => !(!unlocked || ready === 0) && toggleUnit(t.id)}>
                    <span className="swatch" style={{ background: t.color }} />
                    <div className="col grow" style={{ gap: 2 }}>
                      <b style={{ fontSize: 13 }}>{t.name}</b>
                      <span className="dimmer" style={{ fontSize: 11 }}>{unlocked ? `${ready}/${members} agents disponibles · ${t.costPerHour} €/h` : `Débloqué au grade ${CAREER_RANKS[t.minRank].title}`}</span>
                    </div>
                    <input type="checkbox" readOnly checked={on} />
                  </div>
                );
              })}
            </div>
            <div className="card col">
              <h2>Véhicules ({vehicles.length})</h2>
              {profile.fleet.map((f) => {
                const def = VEHICLES[f.type];
                const ok = f.condition >= 20 && f.fuel >= 10;
                const on = vehicles.includes(f.id);
                return (
                  <div key={f.id} className={`deploy-item ${on ? 'on' : ''} ${!ok ? 'disabled' : ''}`} onClick={() => ok && toggleVeh(f.id)}>
                    <div className="col grow" style={{ gap: 2 }}>
                      <b style={{ fontSize: 13 }}>{f.name} <span className="dimmer" style={{ fontWeight: 400 }}>· {def.name}</span></b>
                      <div className="row" style={{ fontSize: 11 }}>
                        <span className="dimmer" style={{ width: 64, whiteSpace: "nowrap" }}>État {Math.round(f.condition)}%</span>
                        <div style={{ width: 60 }}><Bar value={f.condition} /></div>
                        <span className="dimmer" style={{ width: 70, whiteSpace: "nowrap" }}>Carb. {Math.round(f.fuel)}%</span>
                        <div style={{ width: 60 }}><Bar value={f.fuel} /></div>
                      </div>
                    </div>
                    {!ok ? <span className="chip red">Indisponible</span> : <input type="checkbox" readOnly checked={on} />}
                  </div>
                );
              })}
              <div className="sep" />
              <h2>Météo</h2>
              <div className="seg">
                <button className={weather === 'random' ? 'on' : ''} onClick={() => setWeather('random')}>Prévision</button>
                {mission.weather.map((w) => (
                  <button key={w} className={weather === w ? 'on' : ''} onClick={() => setWeather(w)}>{WEATHER_LABELS[w]}</button>
                ))}
              </div>
            </div>
          </div>

          <div className="card row" style={{ position: 'sticky', bottom: 0 }}>
            <div className="col" style={{ gap: 2 }}>
              <span className="dimmer upper" style={{ fontSize: 10 }}>Coût estimé du dispositif</span>
              <b className="mono" style={{ fontSize: 18, color: cost > mission.budget ? 'var(--red)' : 'var(--txt)' }}>{formatMoneyShort(cost)} <span className="dimmer" style={{ fontSize: 12 }}>/ {formatMoneyShort(mission.budget)}</span></b>
            </div>
            <span className="spacer" />
            {locked && <span className="chip red">Grade requis : {CAREER_RANKS[mission.unlockRank].title}</span>}
            {effUnits.length === 0 && <span className="chip amber">Engagez au moins une unité</span>}
            <button className="btn primary" disabled={locked || effUnits.length === 0} onClick={launch}>Lancer l’opération →</button>
          </div>
        </div>
      </div>
    </ScreenFrame>
  );
}
