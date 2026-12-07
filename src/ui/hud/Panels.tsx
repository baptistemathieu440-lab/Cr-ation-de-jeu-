import { useState } from 'react';
import { useHud } from '../../store/hudStore';
import { Bar, Gauge } from '../components/common';
import { useSession } from './context';

const TASKS: Record<string, string> = { none: 'En attente', evacuate: 'Évacuation sanitaire', return: 'Retour au PC', water: 'Lanceur d’eau actif' };

export function UnitsPanel() {
  const units = useHud((h) => h.snap!.units);
  const session = useSession();
  const [open, setOpen] = useState(true);
  let n = 0;
  return (
    <div className="panel units" style={{ flexShrink: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
      <div className="panel-h">
        Unités
        <span className="tag dimmer">clic : sélection · double-clic : centrer</span>
        <button className="collapse-btn" onClick={() => setOpen(!open)}>{open ? '▾' : '▸'}</button>
      </div>
      {open && (
        <div style={{ overflow: 'auto' }}>
          {units.map((u) => {
            const key = u.kind === 'command' ? 9 : ++n;
            return (
              <div
                key={u.id}
                className={`unit-card ${u.selected ? 'sel' : ''}`}
                onClick={(e) => session.selectUnit(u.id, e.shiftKey || e.ctrlKey)}
                onDoubleClick={() => session.focusUnit(u.id)}
              >
                <div className="n">
                  <span className="swatch" style={{ background: u.color }} />
                  {u.name}
                  <span className="cs">[{key}] {u.callsign}</span>
                </div>
                <div className="st">
                  <span>{u.order}</span>·<span>{u.formation}</span>·<span>{u.posture}</span>
                  <span className={u.active < u.members ? 'amber' : 'dimmer'}>{u.active}/{u.members}</span>
                  {u.radioDegraded && <span className="red">Radio ⚠</span>}
                  {u.pressure > 0.5 && <span className="red">Sous pression</span>}
                </div>
                {u.kind !== 'command' && (
                  <div className="bars" title="Santé · Fatigue · Stress">
                    <Bar value={u.health} />
                    <Bar value={u.fatigue} invert />
                    <Bar value={u.stress} invert />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function VehiclesPanel() {
  const vehicles = useHud((h) => h.snap!.vehicles);
  const session = useSession();
  const [open, setOpen] = useState(true);
  if (!vehicles.length) return null;
  return (
    <div className="panel" style={{ flexShrink: 0 }}>
      <div className="panel-h">
        Véhicules
        <button className="collapse-btn" onClick={() => setOpen(!open)}>{open ? '▾' : '▸'}</button>
      </div>
      {open &&
        vehicles.map((v) => (
          <div key={v.id} className={`veh-row ${v.selected ? 'sel' : ''}`} onClick={() => session.selectVehicle(v.id)} onDoubleClick={() => session.focusVehicle(v.id)} title={v.typeName}>
            <b style={{ width: 62 }}>{v.name}</b>
            <span className="dimmer grow" style={{ fontSize: 11 }}>
              {v.driven ? 'Conduite manuelle' : TASKS[v.task] ?? v.task}
              {v.passengers ? ` · ${v.passengers}/${v.capacity} à bord` : ''}
              {v.detainees ? ` · ${v.detainees} interp.` : ''}
            </span>
            {v.siren && <span className="red" title="Gyrophares">◉</span>}
            <div style={{ width: 36 }} title={`État ${Math.round(v.condition)} %`}><Bar value={v.condition} /></div>
          </div>
        ))}
    </div>
  );
}

export function ObjectivesPanel() {
  const objectives = useHud((h) => h.snap!.objectives);
  return (
    <div className="panel" style={{ flexShrink: 0 }}>
      <div className="panel-h">Objectifs</div>
      <div className="panel-b" style={{ padding: '6px 12px' }}>
        {objectives.map((o) => (
          <div key={o.def.id} className={`obj ${o.def.primary ? 'primary' : ''}`}>
            <span className="ic" style={{ color: o.status === 'success' ? 'var(--green)' : o.status === 'failed' ? 'var(--red)' : o.def.primary ? 'var(--amber)' : 'var(--txt3)' }}>
              {o.status === 'success' ? '✓' : o.status === 'failed' ? '✗' : o.def.primary ? '◆' : '◇'}
            </span>
            <div className="col" style={{ gap: 0 }}>
              <span className="l">{o.def.label}</span>
              {o.detail && <span className="d">{o.detail}</span>}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function LogPanel() {
  const log = useHud((h) => h.snap!.log);
  const session = useSession();
  const items = [...log].reverse().slice(0, 40);
  return (
    <div className="panel" style={{ minHeight: 0, display: 'flex', flexDirection: 'column', flexShrink: 1 }}>
      <div className="panel-h">Radio &amp; journal</div>
      <div className="panel-b log" style={{ padding: '6px 12px' }}>
        {items.map((e, i) => (
          <div key={`${e.t}-${i}`} className={`e ${e.level} ${e.pos ? 'pos' : ''}`} onClick={() => e.pos && session.focusPoint(e.pos.x, e.pos.z)}>
            <span className="t">{e.clock}</span>
            <span className="x">{e.text}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function InspectPanel() {
  const info = useHud((h) => h.snap!.inspect);
  if (!info) return null;
  return (
    <div className="panel inspect">
      {info.kind === 'cop' && (
        <>
          <div className="panel-h">
            {info.commander ? 'Commandant' : info.leader ? 'Chef d’unité' : 'Agent'}
            <span className="tag mono">{info.matricule}</span>
          </div>
          <div className="panel-b col" style={{ gap: 8 }}>
            <div>
              <b>{info.name}</b>
              <div className="dim" style={{ fontSize: 11.5 }}>{info.grade} · {info.unit}</div>
            </div>
            <div className="kv">
              <span>Spécialité</span><span>{info.specialty}</span>
              <span>État</span><span>{info.state}</span>
              <span>Expérience</span><span>{Math.round(info.experience)}</span>
              <span>Discipline</span><span>{Math.round(info.discipline)}</span>
              <span>Interpellations</span><span>{info.arrests}</span>
              {info.faults > 0 && <><span>Fautes</span><span className="red">{info.faults}</span></>}
            </div>
            <Gauge label="Santé" value={info.health} />
            <Gauge label="Fatigue" value={info.fatigue} invert />
            <Gauge label="Stress" value={info.stress} invert />
            <div style={{ fontSize: 11 }} className="dim">{info.equipment.join(' · ')}</div>
            {info.history.length > 0 && <div style={{ fontSize: 11 }} className="dimmer">{info.history[info.history.length - 1]}</div>}
          </div>
        </>
      )}
      {info.kind === 'civ' && (
        <>
          <div className="panel-h">
            {info.journalist ? 'Journaliste' : 'Civil'}
            <span className="tag">{info.identified ? <span className="chip red">Infraction constatée</span> : <span className="chip">Aucune infraction</span>}</span>
          </div>
          <div className="panel-b col" style={{ gap: 8 }}>
            <div>
              <b>{info.name}</b>
              <div className="dim" style={{ fontSize: 11.5 }}>{info.age} ans · {info.profileHint}</div>
            </div>
            <div className="kv">
              <span>Comportement</span><span>{info.observed}</span>
              {info.state === 'injured' && <><span>Blessure</span><span className={info.serious ? 'red' : 'amber'}>{info.serious ? 'Grave' : 'Légère'}{info.treated ? ' · prise en charge' : ''}</span></>}
            </div>
            <Gauge label="Colère (estimée)" value={info.anger * 100} invert />
            <Gauge label="Peur (estimée)" value={info.fear * 100} invert />
            <Gauge label="Santé" value={info.health} />
            {!info.identified && <div className="dimmer" style={{ fontSize: 11 }}>Interpeller sans infraction constatée constituerait une interpellation injustifiée.</div>}
          </div>
        </>
      )}
      {info.kind === 'vehicle' && (
        <>
          <div className="panel-h">{info.typeName}<span className="tag mono">{info.name}</span></div>
          <div className="panel-b col" style={{ gap: 8 }}>
            <div className="dim" style={{ fontSize: 11.5 }}>{info.role}</div>
            <div className="kv">
              <span>Vitesse</span><span className="mono">{Math.round(info.speed)} / {Math.round(info.maxSpeed)} km/h</span>
              <span>À bord</span><span>{info.passengers}/{info.capacity}</span>
              {info.detaineeCapacity > 0 && <><span>Interpellés</span><span>{info.detainees}/{info.detaineeCapacity}</span></>}
              <span>Consommation</span><span>{info.consumption} L/100 km</span>
              <span>Gyrophares</span><span>{info.siren ? 'Activés' : 'Éteints'}</span>
              <span>Conduite</span><span>{info.driven ? 'Manuelle (ZQSD/WASD)' : 'Automatique'}</span>
            </div>
            <Gauge label="État mécanique" value={info.condition} />
            <Gauge label="Carburant" value={info.fuel} />
          </div>
        </>
      )}
    </div>
  );
}
