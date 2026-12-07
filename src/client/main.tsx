import { createRoot } from 'react-dom/client';
import { App } from './App';
import { setVolume } from './audio';
import { useStore } from './store';
import './styles.css';

setVolume(useStore.getState().settings.volume);
createRoot(document.getElementById('root')!).render(<App />);
