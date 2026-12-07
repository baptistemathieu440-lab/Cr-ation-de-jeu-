import { rankForXp } from '../../data/ranks';
import type { MissionReport } from '../../missions/report';
import { WEATHER_LABELS } from '../../sim/types';
import { useApp } from '../../store/appStore';
import { Gauge, ScreenFrame, Sparkline, formatMoneyShort } from '../components/common';

export function ReportView({ r }: { r: MissionReport }) {
  const m = r.metrics;
  return (
    <div className="col" style={{ gap: 16, maxWidth: 1300 }}>
      <div className="card row" style={{ gap: 20, alignItems: 'center' }}>
        <div className={`grade ${r.grade}`}>{r.grade}</div>
        <div className="col grow" style={{ gap: 4 }}>
          <span className={r.success ? 'green upper' : 'red upper'} style={{ fontWeight: 800, letterSpacing: '0.2em' }}>{r.success ? 'Mission accomplie' : 'Échec de la mission'}</span>
          <h3 style={{ fontSize: 22 }}>{r.missionTitle}</h3>
          <span className="dim">{r.reason}</span>
          <span className="dimmer" style={{ fontSize: 12 }}>{new Date(r.date).toLocaleString('fr-FR')} · durée {Math.round(r.duration / 60)} min · météo {WEATHER_LABELS[r.weather]}</span>
        </div>
        <div className="col" style={{ alignItems: 'flex-end', gap: 4 }}>
          <span className="mono" style={{ fontSize: 30, fontWeight: 800 }}>{r.score}<span className="dimmer" style={{ fontSize: 14 }}>/100</span></span>
          <span className="chip blue">+{r.xpGained} XP</span>
          <span className={`chip ${r.budgetDelta >= 0 ? 'green' : 'red'}`}>{r.budgetDelta >= 0 ? '+' : ''}{formatMoneyShort(r.budgetDelta)}</span>
          <span className={`chip ${r.reputationDelta >= 0 ? 'green' : 'red'}`}>Réputation {r.reputationDelta >= 0 ? '+' : ''}{r.reputationDelta}</span>
        </div>
      </div>
      <div className="grid3">
        <div className="card col">
          <h2>Indicateurs finaux</h2>
          <Gauge label="Tension moyenne" value={r.avgTension} invert />
          <Gauge label="Sécurité des civils" value={m.civilSafety} />
          <Gauge label="État des agents" value={m.agentState} />
          <Gauge label="Confiance du public" value={m.publicTrust} />
          <Gauge label="Respect des procédures" value={m.procedure} />
          <Gauge label="Efficacité" value={m.efficiency} />
          <div className="gauge"><div className="lbl"><span>Coût</span><b className={r.cost > r.budget ? 'red' : ''}>{formatMoneyShort(r.cost)} / {formatMoneyShort(r.budget)}</b></div></div>
          <h2 style={{ marginTop: 8 }}>Tension</h2>
          <Sparkline data={r.tensionHistory} height={70} />
        </div>
        <div className="card col">
          <h2>Objectifs</h2>
          {r.objectives.map((o, i) => (
            <div key={i} className="obj">
              <span className="ic" style={{ color: o.status === 'success' ? 'var(--green)' : o.status === 'failed' ? 'var(--red)' : 'var(--amber)' }}>{o.status === 'success' ? '✓' : o.status === 'failed' ? '✗' : '–'}</span>
              <div className="col" style={{ gap: 0 }}>
                <span style={{ fontWeight: o.primary ? 600 : 400 }}>{o.label}{o.primary ? '' : ' (secondaire)'}</span>
                <span className="d">{o.detail}</span>
              </div>
            </div>
          ))}
          <h2 style={{ marginTop: 8 }}>Bilan chiffré</h2>
          <div className="kv" style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '3px 12px', fontSize: 12.5 }}>
            <span className="dimmer">Interpellations</span><span>{r.stats.arrestsJustified} justifiées · {r.stats.arrestsWrong} injustifiées</span>
            <span className="dimmer">Blessés civils</span><span>{r.stats.civInjured} (graves : {r.stats.civSerious})</span>
            <span className="dimmer">Agents blessés</span><span>{r.stats.officerInjuries}</span>
            <span className="dimmer">Usages de la force</span><span>{r.stats.forceUses}</span>
            <span className="dimmer">Sommations</span><span>{r.stats.warnings}</span>
            <span className="dimmer">Fautes</span><span>{r.stats.faults}</span>
            <span className="dimmer">Tension maximale</span><span>{Math.round(r.stats.peakTension)}</span>
          </div>
        </div>
        <div className="card col">
          <h2>Revue de presse</h2>
          {r.headlines.map((h, i) => <div key={i} className="headline">{h}</div>)}
          <h2 style={{ marginTop: 8 }}>Appréciation de la hiérarchie</h2>
          <p className="dim" style={{ margin: 0, lineHeight: 1.5, fontSize: 13 }}>{r.hierarchy}</p>
          <h2 style={{ marginTop: 8 }}>Inspection générale</h2>
          <p style={{ margin: 0, lineHeight: 1.5, fontSize: 13 }} className={r.investigation.opened ? 'amber' : 'dim'}>{r.investigation.text}</p>
          {r.investigation.sanction && <span className="chip red" style={{ alignSelf: 'flex-start' }}>Sanction : {r.investigation.sanction}</span>}
          {r.rewards.length > 0 && (
            <>
              <h2 style={{ marginTop: 8 }}>Distinctions</h2>
              {r.rewards.map((x, i) => <span key={i} className="chip green" style={{ alignSelf: 'flex-start' }}>{x}</span>)}
            </>
          )}
        </div>
      </div>
      <div className="grid2">
        <div className="card">
          <h2>Main courante – incidents ({r.incidents.length})</h2>
          <div style={{ maxHeight: 300, overflow: 'auto' }}>
            {r.incidents.length === 0 && <span className="dim">Aucun incident consigné.</span>}
            {r.incidents.map((i, k) => (
              <div key={k} className="incident">
                <span className="mono dimmer" style={{ fontSize: 11 }}>{i.clock}</span>
                <span style={{ color: i.kind === 'good' ? 'var(--green)' : i.severity >= 3 ? 'var(--red)' : i.severity === 2 ? 'var(--amber)' : 'var(--txt2)' }}>{i.text}</span>
                {i.witnessed && <span className="chip amber" title="Filmé par des journalistes ou des témoins">📷</span>}
              </div>
            ))}
          </div>
        </div>
        <div className="card">
          <h2>Personnel engagé</h2>
          <div style={{ maxHeight: 300, overflow: 'auto' }}>
            <table className="tbl">
              <thead><tr><th>Agent</th><th>Unité</th><th>Santé</th><th>Fatigue</th><th>Interp.</th><th>Note</th></tr></thead>
              <tbody>
                {r.officers.map((o) => (
                  <tr key={o.personnelId}>
                    <td>{o.name}</td>
                    <td className="dim">{o.unit}</td>
                    <td className={o.health < 50 ? 'red' : ''}>{Math.round(o.health)}</td>
                    <td>{Math.round(o.fatigue)}</td>
                    <td>{o.arrests}</td>
                    <td className="dim" style={{ fontSize: 11.5 }}>{o.note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}

export function ReportScreen() {
  const { report, profile, go, setSetup, setup } = useApp();
  if (!report) return null;
  const rank = profile ? rankForXp(profile.xp) : null;
  const prevRank = profile ? rankForXp(profile.xp - report.xpGained) : null;
  const promoted = rank && prevRank && rank.id > prevRank.id;
  return (
    <ScreenFrame
      title="Rapport de fin de mission"
      crumb="Compte rendu d’opération"
      onBack={() => go('missions')}
      actions={
        <div className="row">
          {setup && <button className="btn" onClick={() => { setSetup({ ...setup, seed: Math.floor(Math.random() * 1e9) }); go('loading'); }}>Rejouer</button>}
          <button className="btn primary" onClick={() => go('missions')}>Continuer →</button>
        </div>
      }
    >
      {promoted && (
        <div className="card" style={{ marginBottom: 16, borderColor: 'var(--amber)', background: 'rgba(255,176,32,0.08)' }}>
          <b className="amber upper" style={{ letterSpacing: '0.15em' }}>★ Promotion : {rank!.title}</b>
          <div className="dim" style={{ marginTop: 4 }}>{rank!.perks.join(' · ')}</div>
        </div>
      )}
      <ReportView r={report} />
    </ScreenFrame>
  );
}
