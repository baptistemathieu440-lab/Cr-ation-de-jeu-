import { CATEGORY_LABELS } from '../../missions/types';
import { MISSIONS } from '../../missions/defs';
import { useApp } from '../../store/appStore';
import { Gauge, ScreenFrame, Sparkline } from '../components/common';

export function StatsScreen() {
  const profile = useApp((s) => s.profile);
  if (!profile) return null;
  const h = profile.history;
  const sum = (f: (r: (typeof h)[number]) => number) => h.reduce((s, r) => s + f(r), 0);
  const n = h.length || 1;
  const wins = h.filter((r) => r.success).length;
  const grades = ['S', 'A', 'B', 'C', 'D', 'E'].map((g) => [g, h.filter((r) => r.grade === g).length] as const);
  const big = (label: string, v: string | number, cls = '') => (
    <div className="card col" style={{ gap: 2 }}>
      <span className="dimmer upper" style={{ fontSize: 10 }}>{label}</span>
      <span className={`mono ${cls}`} style={{ fontSize: 26, fontWeight: 700 }}>{v}</span>
    </div>
  );
  return (
    <ScreenFrame title="Statistiques" crumb={profile.commander}>
      {h.length === 0 ? <div className="card dim">Aucune opération effectuée pour l’instant.</div> : (
        <div className="col" style={{ gap: 16, maxWidth: 1300 }}>
          <div className="grid4">
            {big('Opérations', h.length)}
            {big('Taux de réussite', `${Math.round((wins / n) * 100)} %`, wins / n >= 0.6 ? 'green' : 'amber')}
            {big('Score moyen', Math.round(sum((r) => r.score) / n))}
            {big('Interpellations justifiées', sum((r) => r.stats.arrestsJustified))}
            {big('Interpellations injustifiées', sum((r) => r.stats.arrestsWrong), sum((r) => r.stats.arrestsWrong) ? 'red' : '')}
            {big('Blessés civils', sum((r) => r.stats.civInjured))}
            {big('Agents blessés', sum((r) => r.stats.officerInjuries))}
            {big('Usages de la force', sum((r) => r.stats.forceUses))}
          </div>
          <div className="grid2">
            <div className="card col">
              <h2>Moyennes des indicateurs</h2>
              <Gauge label="Tension moyenne" value={sum((r) => r.avgTension) / n} invert />
              <Gauge label="Sécurité des civils" value={sum((r) => r.metrics.civilSafety) / n} />
              <Gauge label="État des agents" value={sum((r) => r.metrics.agentState) / n} />
              <Gauge label="Confiance du public" value={sum((r) => r.metrics.publicTrust) / n} />
              <Gauge label="Respect des procédures" value={sum((r) => r.metrics.procedure) / n} />
              <h2 style={{ marginTop: 8 }}>Évolution du score</h2>
              <Sparkline data={h.map((r) => r.score)} color="#4cc3ff" height={70} />
            </div>
            <div className="card col">
              <h2>Répartition des notes</h2>
              <div className="row" style={{ alignItems: 'flex-end', height: 110, gap: 10 }}>
                {grades.map(([g, c]) => (
                  <div key={g} className="col" style={{ alignItems: 'center', gap: 4, flex: 1 }}>
                    <span className="mono dim" style={{ fontSize: 11 }}>{c}</span>
                    <div style={{ width: '100%', height: `${(c / Math.max(1, ...grades.map((x) => x[1]))) * 80}px`, background: 'var(--blue2)', borderRadius: 3, minHeight: 2 }} />
                    <b>{g}</b>
                  </div>
                ))}
              </div>
              <h2 style={{ marginTop: 8 }}>Par opération</h2>
              <table className="tbl">
                <thead><tr><th>Opération</th><th>Catégorie</th><th>Tentatives</th><th>Meilleur</th></tr></thead>
                <tbody>
                  {MISSIONS.filter((m) => h.some((r) => r.missionId === m.id)).map((m) => {
                    const rs = h.filter((r) => r.missionId === m.id);
                    const best = rs.reduce((a, b) => (b.score > a.score ? b : a));
                    return (
                      <tr key={m.id}>
                        <td>{m.title}</td>
                        <td className="dim">{CATEGORY_LABELS[m.category]}</td>
                        <td className="mono">{rs.length}</td>
                        <td className={best.success ? 'green' : 'red'}>{best.grade} ({best.score})</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </ScreenFrame>
  );
}
