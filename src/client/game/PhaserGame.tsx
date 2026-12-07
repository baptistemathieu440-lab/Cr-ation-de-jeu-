import Phaser from 'phaser';
import { useEffect, useRef } from 'react';
import { GameScene } from './GameScene';

/** Monte le canvas Phaser dans un div React et le détruit au démontage. */
export function PhaserGame() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!ref.current) return;
    const game = new Phaser.Game({
      type: Phaser.AUTO,
      parent: ref.current,
      backgroundColor: '#7fb069',
      scale: { mode: Phaser.Scale.RESIZE, width: '100%', height: '100%' },
      render: { antialias: true, roundPixels: false },
      scene: [GameScene],
      banner: false,
      input: { activePointers: 2 },
    });
    return () => game.destroy(true);
  }, []);
  return <div ref={ref} className="phaser-host" />;
}
