import { FORMATION_LABELS, POSTURE_LABELS, type Formation, type Posture } from '../../sim/types';
import { useHud } from '../../store/hudStore';
import { useSession } from './context';

const FORMS: Formation[] = ['line', 'double', 'column', 'wedge', 'circle', 'spread'];
const POSTS: Posture[] = ['dialogue', 'vigilance', 'fermete'];

export function CommandBar() {
  const s = useHud((h) => h.snap)!;
  const session = useSession();
  const sel = s.units.filter((u) => u.selected);
  const veh = s.vehicles.find((v) => v.selected);
  const any = sel.length > 0 || s.selectedOfficers > 0;
  const one = sel.length === 1 ? sel[0] : null;
  const gasOk = s.gasAllowed && s.gasStock > 0 && sel.some((u) => u.gasQualified);
  const gasTitle = !s.gasAllowed
    ? 'Interdit par la hiérarchie pour cette opération'
    : s.gasStock <= 0
      ? 'Stock épuisé'
      : !sel.some((u) => u.gasQualified)
        ? 'Aucune unité sélectionnée qualifiée (formation « Moyens lacrymogènes »)'
        : `Lancer (clic sur la zone) – stock ${s.gasStock}. Sommations : ${s.warnings}/2`;

  const B = ({ label, k, onClick, on, dis, force, title }: { label: string; k?: string; onClick: () => void; on?: boolean; dis?: boolean; force?: boolean; title?: string }) => (
    <button className={`cmdbtn ${on ? 'on' : ''} ${force ? 'force' : ''}`} disabled={dis} onClick={onClick} title={title}>
      {label}
      {k && <kbd>{k}</kbd>}
    </button>
  );

  if (veh && !any) {
    return (
      <div className="panel cmdbar">
        <div className="grp">
          <span className="gl">{veh.name}</span>
          <span className="dim" style={{ fontSize: 11.5 }}>Clic droit : déplacer le véhicule</span>
        </div>
        <div className="grp">
          <span className="gl">Actions</span>
          <B label={veh.driven ? 'Quitter la conduite' : 'Conduire'} k="F" on={veh.driven} onClick={() => session.toggleDrive()} />
          <B label={veh.siren ? 'Gyrophares ON' : 'Gyrophares'} k="B" on={veh.siren} onClick={() => session.unitAction('siren')} />
          {veh.passengers > 0 && <B label="Débarquer" k="U" onClick={() => session.unitAction('disembark')} />}
          {veh.type === 'water' && <B label="Lanceur d’eau" k="T" force onClick={() => session.unitAction('water')} title={`Sommations : ${s.warnings}/2`} />}
          <B label="Sommation" k="N" onClick={() => session.unitAction('warning')} title="Sommation au haut-parleur (véhicule de commandement : portée 70 m)" />
          <B label="Centrer" onClick={() => session.focusVehicle(veh.id)} />
        </div>
      </div>
    );
  }

  if (!any) {
    return (
      <div className="panel cmdbar">
        <div className="grp" style={{ fontSize: 12 }}>
          <span className="dim">
            Sélectionnez une unité (clic, touches <b>1–8</b>, cadre de sélection) · <b>9</b> = commandant · Clic droit = déplacer · <b>N</b> = sommation · <b>C</b> = vue immersive
          </span>
        </div>
        <div className="grp">
          <span className="gl">Caméra</span>
          <B label="Tactique" on={s.cameraMode === 'tactical'} onClick={() => session.setCameraMode('tactical')} />
          <B label="Immersive" k="C" on={s.cameraMode === 'immersive'} onClick={() => session.setCameraMode('immersive')} />
          <B label="Sommation" k="N" onClick={() => session.unitAction('warning')} title={`Sommations effectuées : ${s.warnings}/2`} />
        </div>
      </div>
    );
  }

  return (
    <div className="panel cmdbar">
      {sel.length > 0 && (
        <>
          <div className="grp">
            <span className="gl">Formation</span>
            {FORMS.map((f, i) => (
              <B key={f} label={FORMATION_LABELS[f]} k={`⇧${i + 1}`} on={one?.formation === FORMATION_LABELS[f]} onClick={() => session.setFormation(f)} />
            ))}
          </div>
          <div className="grp">
            <span className="gl">Posture</span>
            {POSTS.map((p) => (
              <B key={p} label={POSTURE_LABELS[p]} on={one?.posture === POSTURE_LABELS[p]} onClick={() => session.setPosture(p)}
                title={p === 'dialogue' ? 'Apaise la foule, vulnérable aux casseurs' : p === 'fermete' ? 'Dissuasif, mais irrite les manifestants pacifiques' : 'Équilibre'} />
            ))}
          </div>
        </>
      )}
      <div className="grp">
        <span className="gl">Ordres</span>
        <B label="Tenir" k="H" onClick={() => session.unitAction('hold')} />
        <B label="Dialoguer" k="M" onClick={() => session.unitAction('mediate')} />
        <B label="Orienter" k="O" on={s.mode === 'face'} onClick={() => session.setMode('face')} />
        <B label="Secourir" k="K" onClick={() => session.unitAction('aid')} />
        <B label="Évacuer zone" k="V" onClick={() => session.unitAction('evacuate')} />
        <B label="Relève" k="R" onClick={() => session.unitAction('rest')} />
        <B label="Embarquer" k="U" on={s.mode === 'embark'} onClick={() => session.setMode('embark')} />
        {s.selectedOfficers > 0 && <B label="Rejoindre l’unité" k="J" onClick={() => session.unitAction('rejoin')} />}
      </div>
      <div className="grp">
        <span className="gl">Contrainte</span>
        <B label={`Sommation ${s.warnings}/2`} k="N" onClick={() => session.unitAction('warning')} title="Avertissement légal avant dispersion (portée : mégaphone du commandant 40 m / véhicule PC 70 m)" />
        <B label="Interpeller" k="I" force on={s.mode === 'arrest'} onClick={() => session.setMode('arrest')} title="Puis cliquez sur un individu (infraction constatée requise)" />
        <B label="Repousser" k="P" force onClick={() => session.unitAction('push')} title="Usage de la force : doit être proportionné" />
        <B label={`Lacrymogène (${s.gasStock})`} k="L" force on={s.mode === 'gas'} dis={!gasOk} onClick={() => session.setMode('gas')} title={gasTitle} />
      </div>
    </div>
  );
}
