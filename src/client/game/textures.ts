import Phaser from 'phaser';

/** Textures cartoon générées par le code (aucun fichier image). */
const ANGER = [0xff9e9e, 0xff6b6b, 0xe5383b, 0xa4161a];
const SKIN = 0xf1c27d;

function circle(g: Phaser.GameObjects.Graphics, x: number, y: number, r: number, fill: number, line = 0x1b1b2f, lw = 1.5) {
  g.fillStyle(fill, 1);
  g.fillCircle(x, y, r);
  if (lw) {
    g.lineStyle(lw, line, 1);
    g.strokeCircle(x, y, r);
  }
}

export function makeTextures(scene: Phaser.Scene) {
  if (scene.textures.exists('cop')) return;
  const g = scene.add.graphics();
  const gen = (key: string, w: number, h: number, draw: () => void) => {
    g.clear();
    draw();
    g.generateTexture(key, w, h);
  };

  // ombre douce
  gen('shadow', 24, 14, () => {
    g.fillStyle(0x000000, 0.22);
    g.fillEllipse(12, 7, 22, 12);
  });
  // policier vu de dessus, orienté vers +x : épaules, casque, bouclier
  gen('cop', 24, 24, () => {
    g.fillStyle(0x1f4fb8, 1);
    g.fillEllipse(11, 12, 14, 20);
    g.lineStyle(1.5, 0x0b1a3a, 1);
    g.strokeEllipse(11, 12, 14, 20);
    circle(g, 12, 12, 6, 0x13213f, 0x0b1a3a, 1.5);
    g.fillStyle(0x7fb2ff, 1);
    g.fillRect(15, 9, 2.5, 6);
    g.fillStyle(0xcfd8e3, 1);
    g.fillRoundedRect(19, 4, 4, 16, 2);
    g.lineStyle(1, 0x5b6675, 1);
    g.strokeRoundedRect(19, 4, 4, 16, 2);
  });
  // manifestants : couleur selon la colère
  ANGER.forEach((c, i) => {
    gen(`civ${i}`, 20, 20, () => {
      g.fillStyle(c, 1);
      g.fillEllipse(10, 10, 12, 17);
      g.lineStyle(1.5, 0x3a0a0a, 1);
      g.strokeEllipse(10, 10, 12, 17);
      circle(g, 10, 10, 4.6, SKIN, 0x5a3a1a, 1);
      g.fillStyle(0x5a3a1a, 1);
      g.fillCircle(9, 10, 3.2);
    });
    // fauteur de troubles repéré : capuche noire
    gen(`hood${i}`, 20, 20, () => {
      g.fillStyle(c, 1);
      g.fillEllipse(10, 10, 12, 17);
      g.lineStyle(1.5, 0x000000, 1);
      g.strokeEllipse(10, 10, 12, 17);
      circle(g, 10, 10, 5, 0x111111, 0x000000, 1);
    });
  });
  gen('supA', 20, 20, () => {
    g.fillStyle(0xd62828, 1);
    g.fillEllipse(10, 10, 12, 17);
    g.fillStyle(0xffffff, 1);
    g.fillRect(5, 6, 10, 2);
    g.fillRect(5, 12, 10, 2);
    g.lineStyle(1.5, 0x3a0a0a, 1);
    g.strokeEllipse(10, 10, 12, 17);
    circle(g, 10, 10, 4.6, SKIN, 0x5a3a1a, 1);
  });
  gen('supB', 20, 20, () => {
    g.fillStyle(0x7b2cbf, 1);
    g.fillEllipse(10, 10, 12, 17);
    g.fillStyle(0xffd60a, 1);
    g.fillRect(5, 6, 10, 2);
    g.fillRect(5, 12, 10, 2);
    g.lineStyle(1.5, 0x240046, 1);
    g.strokeEllipse(10, 10, 12, 17);
    circle(g, 10, 10, 4.6, SKIN, 0x5a3a1a, 1);
  });
  gen('banane', 22, 26, () => {
    g.fillStyle(0xffe14d, 1);
    g.fillEllipse(11, 13, 14, 22);
    g.lineStyle(1.5, 0x8a6d00, 1);
    g.strokeEllipse(11, 13, 14, 22);
    g.fillStyle(0x5c4400, 1);
    g.fillRect(9, 1, 4, 4);
    circle(g, 11, 13, 4, SKIN, 0x5a3a1a, 1);
  });
  gen('chien', 22, 14, () => {
    g.fillStyle(0xa0522d, 1);
    g.fillEllipse(10, 7, 16, 9);
    circle(g, 18, 7, 4, 0x8b4513, 0x3b1f0b, 1);
    g.fillStyle(0x3b1f0b, 1);
    g.fillEllipse(18, 3, 3, 4);
    g.fillEllipse(18, 11, 3, 4);
    g.fillRect(0, 6, 4, 2);
  });
  gen('pizza', 28, 16, () => {
    g.fillStyle(0x222222, 1);
    g.fillCircle(5, 8, 4);
    g.fillCircle(23, 8, 4);
    g.fillStyle(0xe63946, 1);
    g.fillRoundedRect(4, 3, 20, 10, 4);
    g.fillStyle(0xffffff, 1);
    g.fillRect(6, 5, 9, 6);
    g.fillStyle(0xf4a261, 1);
    g.fillRect(7, 6, 7, 4);
    circle(g, 18, 8, 3.5, 0xffd166, 0x333333, 1);
  });
  gen('mamie', 20, 20, () => {
    g.fillStyle(0xc77dff, 1);
    g.fillEllipse(10, 10, 13, 17);
    g.lineStyle(1.5, 0x5a189a, 1);
    g.strokeEllipse(10, 10, 13, 17);
    circle(g, 10, 10, 5, 0xeeeeee, 0x999999, 1);
  });
  // panneau de manifestation
  gen('sign', 16, 12, () => {
    g.fillStyle(0xffffff, 1);
    g.fillRoundedRect(1, 1, 14, 8, 1.5);
    g.lineStyle(1, 0x333333, 1);
    g.strokeRoundedRect(1, 1, 14, 8, 1.5);
    g.fillStyle(0xd62828, 1);
    g.fillRect(3, 4, 10, 2);
  });
  // marqueur « fauteur de troubles »
  gen('alert', 12, 14, () => {
    g.fillStyle(0xffd23f, 1);
    g.fillTriangle(6, 0, 12, 12, 0, 12);
    g.lineStyle(1, 0x000000, 1);
    g.strokeTriangle(6, 0, 12, 12, 0, 12);
    g.fillStyle(0x000000, 1);
    g.fillRect(5.2, 4, 1.6, 4.5);
    g.fillRect(5.2, 9.5, 1.6, 1.6);
  });
  gen('ring', 28, 28, () => {
    g.lineStyle(2.5, 0xffffff, 1);
    g.strokeCircle(14, 14, 11);
  });
  gen('dot', 8, 8, () => {
    g.fillStyle(0xffffff, 1);
    g.fillCircle(4, 4, 4);
  });
  gen('rock', 6, 6, () => {
    g.fillStyle(0x6b4f3a, 1);
    g.fillCircle(3, 3, 3);
  });
  // véhicules orientés vers +x
  gen('van', 50, 26, () => {
    g.fillStyle(0x000000, 0.25);
    g.fillRoundedRect(3, 4, 46, 21, 5);
    g.fillStyle(0xf4f6fb, 1);
    g.fillRoundedRect(1, 2, 46, 21, 5);
    g.lineStyle(1.5, 0x1b2a4a, 1);
    g.strokeRoundedRect(1, 2, 46, 21, 5);
    g.fillStyle(0x2f6fed, 1);
    g.fillRect(4, 10, 32, 5);
    g.fillStyle(0x1b2a4a, 1);
    g.fillRoundedRect(36, 4, 8, 17, 2);
    g.fillStyle(0x9aa5b1, 1);
    g.fillRect(22, 6, 8, 13);
  });
  gen('canon', 58, 30, () => {
    g.fillStyle(0x000000, 0.25);
    g.fillRoundedRect(3, 5, 52, 24, 5);
    g.fillStyle(0x2b3a55, 1);
    g.fillRoundedRect(1, 3, 52, 24, 5);
    g.lineStyle(1.5, 0x0d1424, 1);
    g.strokeRoundedRect(1, 3, 52, 24, 5);
    g.fillStyle(0xdfe7f2, 1);
    g.fillRect(4, 13, 30, 4);
    g.fillStyle(0x0d1424, 1);
    g.fillRoundedRect(42, 6, 9, 18, 2);
    circle(g, 26, 15, 6, 0x9aa5b1, 0x0d1424, 1.5);
    g.fillStyle(0x9aa5b1, 1);
    g.fillRect(28, 13.5, 14, 3);
  });
  gen('lightR', 10, 10, () => {
    g.fillStyle(0xff3b3b, 0.95);
    g.fillCircle(5, 5, 4);
  });
  gen('lightB', 10, 10, () => {
    g.fillStyle(0x3b8bff, 0.95);
    g.fillCircle(5, 5, 4);
  });
  gen('tree', 34, 34, () => {
    g.fillStyle(0x000000, 0.18);
    g.fillCircle(19, 19, 14);
    g.fillStyle(0x4c9a2a, 1);
    g.fillCircle(16, 16, 14);
    g.fillStyle(0x6cbf43, 1);
    g.fillCircle(13, 12, 8);
    g.lineStyle(1.5, 0x2d5a18, 1);
    g.strokeCircle(16, 16, 14);
  });
  gen('rain', 64, 64, () => {
    g.lineStyle(1, 0xcfe8ff, 0.55);
    for (let i = 0; i < 18; i++) {
      const x = (i * 37) % 64, y = (i * 23) % 64;
      g.lineBetween(x, y, x - 3, y + 9);
    }
  });
  gen('flag', 18, 14, () => {
    g.fillStyle(0x2f6fed, 1);
    g.fillRect(0, 0, 6, 12);
    g.fillStyle(0xffffff, 1);
    g.fillRect(6, 0, 6, 12);
    g.fillStyle(0xe63946, 1);
    g.fillRect(12, 0, 6, 12);
  });
  g.destroy();
}

export function civTexture(kind: number, flags: number): string {
  const level = flags & 3;
  switch (kind) {
    case 3:
      return 'supA';
    case 4:
      return 'supB';
    case 5:
      return 'banane';
    case 6:
      return 'chien';
    case 7:
      return 'pizza';
    case 8:
      return 'mamie';
  }
  return flags & 4 ? `hood${level}` : `civ${level}`;
}
