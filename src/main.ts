import { DioramaEngine } from './three/DioramaEngine';
import { UIController } from './ui/UIController';

new UIController();

const container = document.getElementById('game-container')!;
const labelsLayer = document.getElementById('world-labels')!;
new DioramaEngine(container, labelsLayer);
