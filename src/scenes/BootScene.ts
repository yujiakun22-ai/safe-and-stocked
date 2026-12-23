import Phaser from 'phaser';
import { generateAllPixelTextures } from '../art/pixelTextures';
import { gameEvents } from '../events/gameEvents';

export class BootScene extends Phaser.Scene {
  constructor() {
    super({ key: 'BootScene' });
  }

  public create(): void {
    generateAllPixelTextures(this);
    gameEvents.emit('textures-ready');
    this.scene.start('SafeHouseScene');
  }
}
