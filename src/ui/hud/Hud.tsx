import { useApp } from '../../store/appStore';
import { useHud } from '../../store/hudStore';
import { CommandBar } from './CommandBar';
import { Dashboard } from './Dashboard';
import { Minimap } from './Minimap';
import { Decisions, ModeBanner, PauseMenu, SelectionBox, Toasts } from './Overlays';
import { InspectPanel, LogPanel, ObjectivesPanel, UnitsPanel, VehiclesPanel } from './Panels';
import { TopBar } from './TopBar';

/** Interface en jeu, superposée au canvas 3D */
export function Hud() {
  const snap = useHud((s) => s.snap);
  const dashboard = useHud((s) => s.dashboard);
  const pauseMenu = useHud((s) => s.pauseMenu);
  const showFps = useApp((s) => s.settings.showFps);
  if (!snap) return null;
  return (
    <div className="hud">
      <TopBar />
      <div className="left-col">
        <UnitsPanel />
        <VehiclesPanel />
      </div>
      <div className="right-col">
        <ObjectivesPanel />
        <LogPanel />
      </div>
      <InspectPanel />
      <div className="bottom">
        <CommandBar />
      </div>
      <Minimap />
      <Toasts />
      <ModeBanner />
      <Decisions />
      <SelectionBox />
      {snap.paused && !pauseMenu && <div className="paused-tag">PAUSE</div>}
      {showFps && <div className="fps">{snap.fps} FPS</div>}
      {dashboard && <Dashboard />}
      {pauseMenu && <PauseMenu />}
    </div>
  );
}
