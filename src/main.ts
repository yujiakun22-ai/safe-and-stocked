import Phaser from 'phaser';
import { BootScene } from './scenes/BootScene';
import { SafeHouseScene } from './scenes/SafeHouseScene';
import { SupermarketScene } from './scenes/SupermarketScene';
import { UIController } from './ui/UIController';

new UIController();

const config: Phaser.Types.Core.GameConfig = {
  type: Phaser.AUTO,
  parent: 'game-container',
  backgroundColor: '#141c26',
  pixelArt: true,
  roundPixels: true,
  antialias: false,
  scale: {
    mode: Phaser.Scale.RESIZE,
    autoCenter: Phaser.Scale.CENTER_BOTH,
    width: '100%',
    height: '100%',
  },
  scene: [BootScene, SafeHouseScene, SupermarketScene],
};

const game = new Phaser.Game(config);

const container = document.getElementById('game-container');
if (container && typeof ResizeObserver !== 'undefined') {
  const ro = new ResizeObserver((entries) => {
    for (const entry of entries) {
      const w = Math.max(320, Math.floor(entry.contentRect.width));
      const h = Math.max(240, Math.floor(entry.contentRect.height));
      if (w !== game.scale.width || h !== game.scale.height) {
        game.scale.resize(w, h);
      }
    }
  });
  ro.observe(container);
}
