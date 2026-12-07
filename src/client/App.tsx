import { useEffect } from 'react';
import { unlockAudio } from './audio';
import { useStore } from './store';
import { GameScreen } from './ui/GameScreen';
import { JoinScreen, LobbyScreen } from './ui/Lobby';
import { MenuScreen } from './ui/Menu';
import { AchievementsScreen, HelpScreen, LeaderboardScreen, MissionsScreen, SettingsScreen } from './ui/Pages';

export function App() {
  const screen = useStore((s) => s.screen);
  useEffect(() => {
    const u = () => unlockAudio();
    window.addEventListener('pointerdown', u, { once: true });
    window.addEventListener('keydown', u, { once: true });
  }, []);
  switch (screen) {
    case 'game':
      return <GameScreen />;
    case 'lobby':
      return <LobbyScreen />;
    case 'join':
      return <JoinScreen />;
    case 'missions':
      return <MissionsScreen />;
    case 'settings':
      return <SettingsScreen />;
    case 'classement':
      return <LeaderboardScreen />;
    case 'succes':
      return <AchievementsScreen />;
    case 'aide':
      return <HelpScreen />;
    default:
      return <MenuScreen />;
  }
}
