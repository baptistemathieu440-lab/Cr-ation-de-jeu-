import { CAREER_RANKS, rankForXp } from '../../data/ranks';
import { MISSIONS } from '../../missions/defs';
import { useApp } from '../../store/appStore';
import { Bar, Gauge, ScreenFrame, formatMoneyShort } from '../components/common';

export function CareerScreen() {
  const profile = useApp((s) => s.profile);
  if (!profile) return null;
  const rank = rankForXp(profile.xp);
  const next = CAREER_RANKS[rank.id + 1];
  const done = new Set(profile.history.filter((h) => h.success).map((h) => h.missionId));
  return (
    <ScreenFrame title="Carrière" crumb={profile.commander}>
      <div className="grid2" style={{ maxWidth: 1300 }}>
        <div className="col" style={{ gap: 16 }}>
          <div className="card col">
            <span className="dimmer upper" style={{ fontSize: 11 }}>Grade actuel</span>
            <h3 style={{ fontSize: 26 }}>{rank.title}</h3>
            <div className="row" style={{ fontSize: 12.5 }}>
              <span className="mono">{profile.xp} XP</span>
              <span className="spacer" />
              {next ? <span className="dim">Prochain grade : {next.title} ({next.xp} XP)</span> : <span className="green">Grade maximal atteint</span>}
            </div>
            {next && <Bar value={profile.xp - rank.xp} max={next.xp - rank.xp} color="var(--blue)" />}
            <div className="grid3" style={{ marginTop: 8 }}>
              <div><span className="dimmer" style={{ fontSize: 11 }}>BUDGET</span><div className="mono" style={{ fontSize: 18 }}>{formatMoneyShort(profile.budget)}</div></div>
              <div><span className="dimmer" style={{ fontSize: 11 }}>OPÉRATIONS</span><div className="mono" style={{ fontSize: 18 }}>{profile.history.length}</div></div>
              <div><span className="dimmer" style={{ fontSize: 11 }}>DIFFICULTÉ</span><div style={{ fontSize: 18, textTransform: 'capitalize' }}>{profile.difficulty}</div></div>
            </div>
            <Gauge label="Réputation auprès de la hiérarchie et du public" value={profile.reputation} />
          </div>
          <div className="card">
            <h2>Progression des grades</h2>
            {CAREER_RANKS.map((r) => (
              <div key={r.id} className="row" style={{ padding: '8px 0', borderBottom: '1px solid var(--line)', alignItems: 'flex-start', opacity: r.id > rank.id ? 0.55 : 1 }}>
                <span className={`chip ${r.id === rank.id ? 'blue' : r.id < rank.id ? 'green' : ''}`} style={{ width: 64, justifyContent: 'center' }}>{r.short}</span>
                <div className="col grow" style={{ gap: 2 }}>
                  <b>{r.title} <span className="dimmer mono" style={{ fontWeight: 400, fontSize: 11 }}>{r.xp} XP</span></b>
                  <span className="dim" style={{ fontSize: 12 }}>{r.perks.join(' · ')}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
        <div className="col" style={{ gap: 16 }}>
          <div className="card">
            <h2>Opérations</h2>
            {MISSIONS.map((m) => (
              <div key={m.id} className="row" style={{ padding: '5px 0', fontSize: 12.5 }}>
                <span style={{ width: 18 }} className={done.has(m.id) ? 'green' : m.unlockRank > rank.id ? 'dimmer' : 'amber'}>{done.has(m.id) ? '✓' : m.unlockRank > rank.id ? '🔒' : '•'}</span>
                <span className="grow">{m.title}</span>
                <span className="dimmer" style={{ fontSize: 11 }}>{CAREER_RANKS[m.unlockRank].short}</span>
              </div>
            ))}
          </div>
          <div className="card">
            <h2>Distinctions & évaluations</h2>
            {profile.commendations.length === 0 && <span className="dim">Aucune pour l’instant.</span>}
            {profile.commendations.slice(-10).reverse().map((c, i) => <div key={i} className="obj"><span className="ic green">★</span><span>{c}</span></div>)}
          </div>
          <div className="card">
            <h2>Sanctions disciplinaires</h2>
            {profile.sanctions.length === 0 && <span className="dim">Dossier vierge.</span>}
            {profile.sanctions.slice(-10).reverse().map((c, i) => <div key={i} className="obj"><span className="ic red">!</span><span>{c}</span></div>)}
          </div>
        </div>
      </div>
    </ScreenFrame>
  );
}
