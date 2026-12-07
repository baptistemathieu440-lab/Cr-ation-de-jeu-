import { useState } from 'react';
import { Rng, randomSeed } from '../../core/rng';
import { CAREER_RANKS, SPECIALTIES, rankForXp } from '../../data/ranks';
import { TRAININGS, UNIT_TEMPLATES, type TrainingId } from '../../data/units';
import { makeRecruit } from '../../game/profile';
import { useApp } from '../../store/appStore';
import { Bar, Gauge, ScreenFrame, formatMoneyShort } from '../components/common';

const RECRUIT_COST = 3000;
const REST_COST = 1500;

export function PersonnelScreen() {
  const { profile, updateProfile } = useApp();
  const [unitId, setUnitId] = useState('alpha');
  const [selId, setSelId] = useState<string | null>(null);
  if (!profile) return null;
  const rank = rankForXp(profile.xp);
  const tpl = UNIT_TEMPLATES.find((t) => t.id === unitId)!;
  const unitRec = profile.units.find((u) => u.id === unitId);
  const unlocked = tpl.minRank <= rank.id;
  const members = profile.personnel.filter((p) => p.unitId === unitId).sort((a, b) => Number(b.isLeader) - Number(a.isLeader));
  const sel = profile.personnel.find((p) => p.id === selId) ?? null;
  const tired = members.filter((m) => m.fatigue > 0).length;

  const train = (tid: TrainingId) =>
    updateProfile((p) => {
      const t = TRAININGS[tid];
      const u = p.units.find((x) => x.id === unitId);
      if (!u || p.budget < t.cost || u.trainings.includes(tid)) return;
      p.budget -= t.cost;
      u.trainings.push(tid);
      for (const m of p.personnel) if (m.unitId === unitId) m.history.push(`Formation suivie : ${t.name}.`);
    });
  const recruit = () =>
    updateProfile((p) => {
      if (p.budget < RECRUIT_COST) return;
      p.budget -= RECRUIT_COST;
      const r = makeRecruit(new Rng(randomSeed()), p.nextPersonnelId++, unitId, tpl.kind, false);
      r.experience = Math.min(r.experience, 15);
      r.missions = 0;
      p.personnel.push(r);
    });
  const rest = () =>
    updateProfile((p) => {
      if (p.budget < REST_COST) return;
      p.budget -= REST_COST;
      for (const m of p.personnel) if (m.unitId === unitId) m.fatigue = 0;
    });
  const transfer = (id: string, to: string) =>
    updateProfile((p) => {
      const m = p.personnel.find((x) => x.id === id);
      if (!m || m.isLeader) return;
      m.unitId = to;
      m.history.push(`Muté(e) vers ${UNIT_TEMPLATES.find((t) => t.id === to)?.name}.`);
    });
  const dismiss = (id: string) =>
    updateProfile((p) => {
      p.personnel = p.personnel.filter((x) => x.id !== id || x.isLeader);
    });

  return (
    <ScreenFrame title="Personnel" crumb={`${profile.personnel.length} agents`}>
      <div className="row wrap" style={{ marginBottom: 14 }}>
        {UNIT_TEMPLATES.map((t) => {
          const lk = t.minRank > rank.id;
          return (
            <button key={t.id} className={`btn ${t.id === unitId ? 'active' : ''}`} onClick={() => { setUnitId(t.id); setSelId(null); }} style={{ opacity: lk ? 0.5 : 1 }}>
              <span className="swatch" style={{ background: t.color }} />
              {t.name} {lk && '🔒'}
            </button>
          );
        })}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1.6fr 1fr', gap: 16 }}>
        <div className="col" style={{ gap: 16 }}>
          <div className="card">
            <div className="row">
              <div className="col grow" style={{ gap: 2 }}>
                <h3>{tpl.name} <span className="dimmer mono" style={{ fontSize: 12 }}>{tpl.callsign}</span></h3>
                <span className="dim" style={{ fontSize: 12.5 }}>{tpl.desc}</span>
                {!unlocked && <span className="chip amber" style={{ alignSelf: 'flex-start' }}>Engageable au grade {CAREER_RANKS[tpl.minRank].title}</span>}
              </div>
              <button className="btn small" disabled={profile.budget < RECRUIT_COST || members.length >= tpl.size + 2} onClick={recruit}>Recruter ({formatMoneyShort(RECRUIT_COST)})</button>
              <button className="btn small" disabled={profile.budget < REST_COST || tired === 0} onClick={rest}>Repos complet ({formatMoneyShort(REST_COST)})</button>
            </div>
          </div>
          <div className="card" style={{ padding: 0, maxHeight: 520, overflow: 'auto' }}>
            <table className="tbl">
              <thead><tr><th>Nom</th><th>Grade</th><th>Spécialité</th><th>Exp.</th><th>Disc.</th><th>Fatigue</th><th>Santé</th><th>Statut</th></tr></thead>
              <tbody>
                {members.map((m) => (
                  <tr key={m.id} className={`click ${m.id === selId ? 'sel' : ''}`} onClick={() => setSelId(m.id)}>
                    <td>{m.isLeader && <span className="amber">★ </span>}{m.name}</td>
                    <td className="dim">{m.grade}</td>
                    <td className="dim">{SPECIALTIES[m.specialty].label}</td>
                    <td className="mono">{m.experience}</td>
                    <td className="mono">{m.discipline}</td>
                    <td style={{ width: 70 }}><Bar value={m.fatigue} invert /></td>
                    <td style={{ width: 70 }}><Bar value={m.health} /></td>
                    <td>{m.unavailable > 0 ? <span className="chip red">Indispo. {m.unavailable} mission(s)</span> : <span className="chip green">Disponible</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        <div className="col" style={{ gap: 16 }}>
          {sel ? (
            <div className="card col">
              <span className="dimmer mono" style={{ fontSize: 11 }}>{sel.matricule}</span>
              <h3>{sel.name}</h3>
              <span className="dim">{sel.grade} · {SPECIALTIES[sel.specialty].label}{sel.isLeader ? ' · Chef d’unité' : ''}</span>
              <span className="dimmer" style={{ fontSize: 12 }}>{SPECIALTIES[sel.specialty].desc}</span>
              <Gauge label="Expérience" value={sel.experience} />
              <Gauge label="Discipline" value={sel.discipline} />
              <Gauge label="Fatigue" value={sel.fatigue} invert />
              <Gauge label="Santé" value={sel.health} />
              <div className="row" style={{ fontSize: 12 }}>
                <span>{sel.missions} missions</span>·<span>{sel.arrests} interpellations</span>·<span className={sel.faults ? 'red' : ''}>{sel.faults} fautes</span>·<span className="green">{sel.commendations} félicitations</span>
              </div>
              <h2 style={{ marginTop: 6 }}>Historique</h2>
              <div style={{ maxHeight: 160, overflow: 'auto', fontSize: 12 }} className="dim">
                {[...sel.history].reverse().map((h, i) => <div key={i} style={{ padding: '2px 0' }}>• {h}</div>)}
              </div>
              {!sel.isLeader && (
                <div className="row wrap" style={{ marginTop: 6 }}>
                  <select className="input" style={{ padding: '5px 8px', fontSize: 12 }} value="" onChange={(e) => e.target.value && transfer(sel.id, e.target.value)}>
                    <option value="">Muter vers…</option>
                    {UNIT_TEMPLATES.filter((t) => t.id !== sel.unitId).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                  </select>
                  <button className="btn small danger" onClick={() => { dismiss(sel.id); setSelId(null); }}>Réaffecter hors service</button>
                </div>
              )}
            </div>
          ) : (
            <div className="card dim">Sélectionnez un agent pour consulter son dossier.</div>
          )}
          <div className="card col">
            <h2>Formations de l’unité</h2>
            {(Object.keys(TRAININGS) as TrainingId[]).map((tid) => {
              const t = TRAININGS[tid];
              const has = unitRec?.trainings.includes(tid);
              const lk = t.minRank > rank.id;
              return (
                <div key={tid} className="row" style={{ padding: '6px 0', borderBottom: '1px solid var(--line)', alignItems: 'flex-start' }}>
                  <div className="col grow" style={{ gap: 2 }}>
                    <b style={{ fontSize: 13 }}>{t.name}</b>
                    <span className="dim" style={{ fontSize: 11.5 }}>{t.desc}</span>
                  </div>
                  {has ? <span className="chip green">Acquise</span> : lk ? <span className="chip">🔒 {CAREER_RANKS[t.minRank].short}</span> : (
                    <button className="btn small" disabled={profile.budget < t.cost} onClick={() => train(tid)}>{formatMoneyShort(t.cost)}</button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </ScreenFrame>
  );
}
