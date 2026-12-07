import { useEffect } from 'react';
import { audio } from '../audio/AudioEngine';
import { useApp } from '../store/appStore';
import { CareerScreen } from './screens/CareerScreen';
import { FleetScreen } from './screens/FleetScreen';
import { GameScreen } from './screens/GameScreen';
import { HelpScreen } from './screens/HelpScreen';
import { InventoryScreen } from './screens/InventoryScreen';
import { MainMenu } from './screens/MainMenu';
import { MissionSelect } from './screens/MissionSelect';
import { NewGame } from './screens/NewGame';
import { PersonnelScreen } from './screens/PersonnelScreen';
import { ReportScreen } from './screens/ReportScreen';
import { ReportsScreen } from './screens/ReportsScreen';
import { SettingsScreen } from './screens/SettingsScreen';
import { StatsScreen } from './screens/StatsScreen';

/** Routage des écrans (état global Zustand, pas de routeur d’URL : jeu plein écran) */
export function App() {
  const screen = useApp((s) => s.screen);
  const settings = useApp((s) => s.settings);

  useEffect(() => {
    audio.setMix({ master: settings.master, music: settings.music, sfx: settings.sfx, ambience: settings.ambience });
    audio.voice = settings.radioVoice;
    const unlock = () => {
      audio.ensure();
      const sc = useApp.getState().screen;
      if (sc !== 'game' && sc !== 'loading') audio.startMusic();
    };
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
    // réglages appliqués au démarrage ; les changements passent par setSettings
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // musique de menu hors partie
  useEffect(() => {
    if (screen === 'game' || screen === 'loading') audio.stopMusic();
    else audio.startMusic();
  }, [screen]);

  switch (screen) {
    case 'menu': return <MainMenu />;
    case 'newgame': return <NewGame />;
    case 'missions': return <MissionSelect />;
    case 'loading':
    case 'game': return <GameScreen />;
    case 'report': return <ReportScreen />;
    case 'career': return <CareerScreen />;
    case 'personnel': return <PersonnelScreen />;
    case 'fleet': return <FleetScreen />;
    case 'inventory': return <InventoryScreen />;
    case 'stats': return <StatsScreen />;
    case 'reports': return <ReportsScreen />;
    case 'settings': return <SettingsScreen />;
    case 'help': return <HelpScreen />;
  }
}
