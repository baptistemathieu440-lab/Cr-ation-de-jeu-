import { createContext, useContext } from 'react';
import type { GameSession } from '../../game/GameSession';

export const SessionContext = createContext<GameSession | null>(null);

export function useSession(): GameSession {
  const s = useContext(SessionContext);
  if (!s) throw new Error('SessionContext manquant');
  return s;
}
