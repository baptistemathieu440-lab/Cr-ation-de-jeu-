import { useHud } from '../../store/hudStore';
import { Bar, Gauge, Sparkline, formatMoneyShort } from '../components/common';
import { useSession } from './context';

/** Tableau de bord de commandement (Tab) */
export function Dashboard() {
  const s = useHud((h) => h.snap)!;
  const session = useSession();
  const stats = session.sim.stats;
  const m = s.metrics;
  return (
    <div className="overlay" onClick={() => useHud.getState().toggleDashboard(false)}>
      <div className="panel modal" onClick={(e) => e.stopPropagation()}>
        <div className="panel-h" style={{ fontSize: 13 }}>
          Tableau de bord – {s.missionTitle}
          <span className="tag">{s.clock} · {s.phase} · <kbd className="mono">Tab</kbd> pour fermer</span>
        </div>
        <div className="panel-b" style={{ display: 'grid', gridTemplateColumns: '1.1fr 1fr 1fr', gap: 18 }}>
          <div className="col" style={{ gap: 10 }}>
            <h2>Indicateurs</h2>
            <Gauge label="Tension" value={m.tension} invert />
            <Gauge label="Sécurité des civils" value={m.civilSafety} />
            <Gauge label="État des agents" value={m.agentState} />
            <Gauge label="Confiance du public" value={m.publicTrust} />
            <Gauge label="Respect des procédures" value={m.procedure} />
            <Gauge label="Efficacité" value={m.efficiency} />
            <Gauge label="Couverture médiatique (négative)" value={m.media} invert />
            <div className="gauge">
              <div className="lbl"><span>Coût de l’opération</span><b>{formatMoneyShort(m.cost)} / {formatMoneyShort(s.budget)}</b></div>
              <Bar value={m.cost} max={s.budget} color={m.cost > s.budget ? 'var(--red)' : 'var(--blue)'} />
            </div>
          </div>
          <div className="col" style={{ gap: 10 }}>
            <h2>Évolution de la tension</h2>
            <div className="card" style={{ padding: 8 }}><Sparkline data={s.tensionHistory} height={80} /></div>
            <h2>Situation</h2>
            <div className="kv" style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '4px 14px', fontSize: 12.5 }}>
              <span className="dimmer">Foule présente</span><span>{s.crowd}</span>
              <span className="dimmer">Blessés civils</span><span>{stats.civInjured} (dont {stats.civSerious} graves) · {stats.civTreated} pris en charge</span>
              <span className="dimmer">Agents blessés</span><span>{stats.officerInjuries} · hors de combat {stats.officersDown}</span>
              <span className="dimmer">Interpellations</span><span>{stats.arrestsJustified} justifiées · <span className={stats.arrestsWrong ? 'red' : ''}>{stats.arrestsWrong} injustifiées</span></span>
              <span className="dimmer">Sommations</span><span>{s.warnings}/2</span>
              <span className="dimmer">Usages de la force</span><span>{stats.forceUses} (gaz {stats.gasUsed}, eau {stats.waterUsed})</span>
              <span className="dimmer">Fautes individuelles</span><span className={stats.faults ? 'red' : ''}>{stats.faults}</span>
              <span className="dimmer">Projectiles lancés</span><span>{stats.projectiles}</span>
              <span className="dimmer">Incendies</span><span>{stats.fires}</span>
              <span className="dimmer">Dialogue (s)</span><span>{Math.round(stats.mediationSeconds)}</span>
              <span className="dimmer">Lacrymogènes en stock</span><span>{s.gasStock}{s.gasAllowed ? '' : ' (interdits)'}</span>
            </div>
          </div>
          <div className="col" style={{ gap: 10 }}>
            <h2>Unités</h2>
            {s.units.filter((u) => u.kind !== 'command').map((u) => (
              <div key={u.id} className="card" style={{ padding: 8, cursor: 'pointer' }} onClick={() => { session.selectUnit(u.id); session.focusUnit(u.id); useHud.getState().toggleDashboard(false); }}>
                <div className="row" style={{ fontSize: 12.5 }}>
                  <span className="swatch" style={{ background: u.color }} />
                  <b>{u.name}</b>
                  <span className="spacer" />
                  <span className="dim" style={{ fontSize: 11 }}>{u.order}</span>
                </div>
                <div className="row" style={{ fontSize: 10.5, marginTop: 4 }}>
                  <span className="dimmer" style={{ width: 70 }}>{u.active}/{u.members} actifs</span>
                  <div className="grow col" style={{ gap: 3 }}>
                    <Bar value={u.health} />
                    <Bar value={u.fatigue} invert />
                    <Bar value={u.stress} invert />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
