import { useState } from 'react';
import { audio } from '../../audio/AudioEngine';
import { QUALITY, type Quality } from '../../game/settings';
import { useApp } from '../../store/appStore';
import { ScreenFrame, Seg } from '../components/common';

function Slider({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  return (
    <div className="field">
      <label>{label} – {Math.round(value * 100)} %</label>
      <input type="range" min={0} max={1} step={0.05} value={value} onChange={(e) => onChange(Number(e.target.value))} />
    </div>
  );
}

function Toggle({ label, desc, value, onChange }: { label: string; desc?: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className={`deploy-item ${value ? 'on' : ''}`} onClick={() => onChange(!value)}>
      <div className="col grow" style={{ gap: 1 }}>
        <b style={{ fontSize: 13 }}>{label}</b>
        {desc && <span className="dimmer" style={{ fontSize: 11 }}>{desc}</span>}
      </div>
      <input type="checkbox" readOnly checked={value} />
    </div>
  );
}

export function SettingsScreen() {
  const { settings, setSettings, back, setProfile, profile } = useApp();
  const [confirm, setConfirm] = useState(false);
  const q = QUALITY[settings.quality];
  return (
    <ScreenFrame title="Paramètres" onBack={back}>
      <div className="grid2" style={{ maxWidth: 1100 }}>
        <div className="card col" style={{ gap: 14 }}>
          <h2>Graphismes</h2>
          <Seg<Quality> value={settings.quality} onChange={(v) => setSettings({ quality: v })} options={(Object.keys(QUALITY) as Quality[]).map((v) => ({ v, l: QUALITY[v].label }))} />
          <span className="dim" style={{ fontSize: 12 }}>
            Résolution ×{q.pixelRatio} · ombres {q.shadows ? `${q.shadowMap}px` : 'désactivées'} · antialiasing {q.antialias ? 'oui' : 'non'} · foule max {q.maxCrowd} ·
            {q.dynamicLights ? ' éclairages dynamiques ·' : ''} {q.bloom ? ' bloom ·' : ''} pluie {q.rain} particules
          </span>
          <span className="dimmer" style={{ fontSize: 11.5 }}>Appliqué au prochain lancement d’opération.</span>
          <Toggle label="Afficher les FPS" value={settings.showFps} onChange={(v) => setSettings({ showFps: v })} />
          <h2 style={{ marginTop: 8 }}>Contrôles</h2>
          <Toggle label="Défilement par les bords de l’écran" desc="Déplace la caméra quand la souris touche un bord" value={settings.edgeScroll} onChange={(v) => setSettings({ edgeScroll: v })} />
          <Toggle label="Inverser la rotation de caméra" value={settings.invertRotate} onChange={(v) => setSettings({ invertRotate: v })} />
        </div>
        <div className="card col" style={{ gap: 14 }}>
          <h2>Audio</h2>
          <Slider label="Volume général" value={settings.master} onChange={(v) => setSettings({ master: v })} />
          <Slider label="Musique" value={settings.music} onChange={(v) => setSettings({ music: v })} />
          <Slider label="Effets" value={settings.sfx} onChange={(v) => setSettings({ sfx: v })} />
          <Slider label="Ambiance (foule, ville, pluie)" value={settings.ambience} onChange={(v) => setSettings({ ambience: v })} />
          <Toggle label="Voix radio synthétisées" desc="Messages radio et sommations lus à voix haute (synthèse vocale du navigateur)" value={settings.radioVoice} onChange={(v) => setSettings({ radioVoice: v })} />
          <button className="btn small" style={{ alignSelf: 'flex-start' }} onClick={() => { audio.ensure(); audio.radio('Test radio, PC Valmont à toutes les unités.'); }}>Tester la radio</button>
          {profile && (
            <>
              <h2 style={{ marginTop: 8 }}>Sauvegarde</h2>
              {!confirm ? <button className="btn danger" style={{ alignSelf: 'flex-start' }} onClick={() => setConfirm(true)}>Effacer la carrière</button> : (
                <div className="row">
                  <span className="dim" style={{ fontSize: 12 }}>Irréversible.</span>
                  <button className="btn small" onClick={() => setConfirm(false)}>Annuler</button>
                  <button className="btn small danger" onClick={() => { setProfile(null); setConfirm(false); }}>Confirmer</button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </ScreenFrame>
  );
}
