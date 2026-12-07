import { useEffect } from 'react';
import { unlockAudio } from './audio';
import { useStore } from './store';
import { GameScreen } from './ui/GameScreen';
import { HelpScreen, JoinScreen, MenuScreen } from './ui/Menu';
import { LobbyScreen } from './ui/Lobby';

export function App() {
  const screen = useStore((s) => s.screen);
  useEffect(() => {
    const u = () => unlockAudio();
    window.addEventListener('pointerdown', u);
    window.addEventListener('keydown', u);
    return () => {
      window.removeEventListener('pointerdown', u);
      window.removeEventListener('keydown', u);
    };
  }, []);
  if (screen === 'game') return <GameScreen />;
  if (screen === 'lobby') return <LobbyScreen />;
  if (screen === 'join') return <JoinScreen />;
  if (screen === 'aide') return <HelpScreen />;
  return <MenuScreen />;
}
