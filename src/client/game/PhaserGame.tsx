import Phaser from 'phaser';
import { useEffect, useRef } from 'react';
import { GameScene } from './Scene';

export function PhaserGame() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!ref.current) return;
    const game = new Phaser.Game({
      type: Phaser.AUTO,
      parent: ref.current,
      backgroundColor: '#160c26',
      scale: { mode: Phaser.Scale.RESIZE, width: '100%', height: '100%' },
      scene: [GameScene],
      banner: false,
      input: { keyboard: false, activePointers: 3 },
    });
    return () => game.destroy(true);
  }, []);
  return <div ref={ref} className="phaser-host" />;
}
