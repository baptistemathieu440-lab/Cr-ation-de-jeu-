import { useApp } from '../../store/appStore';
import { ScreenFrame } from '../components/common';
import { ReportView } from './ReportScreen';

export function ReportsScreen() {
  const { profile, viewReport, setViewReport } = useApp();
  if (!profile) return null;
  if (viewReport) {
    return (
      <ScreenFrame title={viewReport.missionTitle} crumb="Archives – rapport d’opération" onBack={() => setViewReport(null)}>
        <ReportView r={viewReport} />
      </ScreenFrame>
    );
  }
  const list = [...profile.history].reverse();
  return (
    <ScreenFrame title="Rapports" crumb="Archives des opérations">
      {list.length === 0 ? <div className="card dim">Aucun rapport archivé.</div> : (
        <div className="card" style={{ padding: 0, maxWidth: 1200 }}>
          <table className="tbl">
            <thead><tr><th>Date</th><th>Opération</th><th>Résultat</th><th>Note</th><th>Score</th><th>Enquête</th><th>XP</th></tr></thead>
            <tbody>
              {list.map((r) => (
                <tr key={r.id} className="click" onClick={() => setViewReport(r)}>
                  <td className="dim mono" style={{ fontSize: 11.5 }}>{new Date(r.date).toLocaleString('fr-FR')}</td>
                  <td><b>{r.missionTitle}</b></td>
                  <td>{r.success ? <span className="chip green">Réussite</span> : <span className="chip red">Échec</span>}</td>
                  <td><b className={'SAB'.includes(r.grade) ? 'green' : r.grade === 'C' ? 'amber' : 'red'}>{r.grade}</b></td>
                  <td className="mono">{r.score}</td>
                  <td>{r.investigation.opened ? <span className="chip amber">Ouverte</span> : <span className="dimmer">—</span>}</td>
                  <td className="mono">+{r.xpGained}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </ScreenFrame>
  );
}
