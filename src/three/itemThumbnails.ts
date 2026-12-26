import * as THREE from 'three';
import { DECORATIONS, type DecorationDef, type DecorationId } from '../data/decorations';
import { ITEMS, type ItemDef, type ItemId } from '../data/items';
import { createDecorationModel } from './decorationModels';
import { disposeObject3D, disposeSceneChildren } from './dispose';
import { createItemModel } from './itemModels';

export const ITEM_THUMB_URLS: Record<ItemId, string> = {} as Record<ItemId, string>;
export const DECOR_THUMB_URLS: Record<DecorationId, string> = {} as Record<DecorationId, string>;

type ThumbTask =
  | { kind: 'item'; def: ItemDef }
  | { kind: 'decor'; def: DecorationDef };

const PRIORITY_ITEMS: ItemId[] = [
  'iced_cola',
  'beef_rolls',
  'luncheon_meat',
  'self_hotpot',
  'hotpot_base',
  'rice_sack',
  'instant_noodles',
  'cat_food',
  'potato_chips',
  'water_case',
  'gas_can',
  'alarm_clock',
  'medkit',
  'antibiotics',
  'toilet_paper',
  'shampoo_set',
  'cat_can',
  'luosifen',
];

let renderStarted = false;
let renderCompleted = false;
const completionListeners = new Set<() => void>();

function scheduleChunk(cb: () => void): void {
  const win = window as Window & {
    requestIdleCallback?: (fn: () => void, opts?: { timeout: number }) => number;
  };
  if (typeof win.requestIdleCallback === 'function') {
    win.requestIdleCallback(cb, { timeout: 90 });
  } else {
    requestAnimationFrame(cb);
  }
}

function buildPriorityQueue(): ThumbTask[] {
  const queue: ThumbTask[] = [];
  const addedItems = new Set<ItemId>();

  const itemById = new Map<ItemId, ItemDef>();
  for (const item of ITEMS) {
    itemById.set(item.id, item);
  }

  // 1. Starter & commonly visible items first for instant inspector readiness
  for (const id of PRIORITY_ITEMS) {
    const def = itemById.get(id);
    if (def && !addedItems.has(id)) {
      addedItems.add(id);
      queue.push({ kind: 'item', def });
    }
  }
  for (const item of ITEMS) {
    if (!addedItems.has(item.id)) {
      addedItems.add(item.id);
      queue.push({ kind: 'item', def: item });
    }
  }

  // 2. Starter-unlocked decorations first, then remaining catalog decorations
  for (const decor of DECORATIONS) {
    if (decor.starterUnlocked) {
      queue.push({ kind: 'decor', def: decor });
    }
  }
  for (const decor of DECORATIONS) {
    if (!decor.starterUnlocked) {
      queue.push({ kind: 'decor', def: decor });
    }
  }

  return queue;
}

/**
 * Asynchronously renders studio-lit, anti-aliased, transparent 144x144 3D miniature portraits
 * for all 38 supplies and 20 safe-house decorations in non-blocking idle slices, emitting
 * `onBatchReady` progressively and releasing the temporary WebGL context immediately on completion.
 */
export function renderAllItemThumbnails(onBatchReady?: () => void): void {
  if (onBatchReady) {
    if (renderCompleted) {
      onBatchReady();
      return;
    }
    completionListeners.add(onBatchReady);
  }
  if (renderStarted) return;
  renderStarted = true;

  const notifyBatch = () => {
    for (const fn of completionListeners) {
      fn();
    }
  };

  const size = 144;
  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: true,
    preserveDrawingBuffer: true,
    powerPreference: 'default',
  });
  renderer.setSize(size, size, false);
  renderer.setPixelRatio(1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;

  // Prefer WebP (faster encode + smaller dataURL with full alpha) with automatic PNG fallback
  const useWebP = renderer.domElement.toDataURL('image/webp', 0.9).startsWith('data:image/webp');
  const encodeThumbnail = (): string =>
    useWebP ? renderer.domElement.toDataURL('image/webp', 0.9) : renderer.domElement.toDataURL('image/png');

  const scene = new THREE.Scene();

  // Isometric-ish 3/4 toy showcase camera
  const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 20);
  camera.position.set(1.45, 1.12, 1.72);
  camera.lookAt(0, 0.25, 0);

  // Soft neutral-warm Nintendo clay studio lighting (warm daylight key + clean neutral rim + gentle fill)
  scene.add(new THREE.HemisphereLight(0xf6fbff, 0x9a8c78, 1.38));

  const keyLight = new THREE.DirectionalLight(0xfff6e4, 1.95);
  keyLight.position.set(2.5, 4.0, 2.8);
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight(0xf2f8ff, 0.85);
  rimLight.position.set(-2.6, 2.4, -1.8);
  scene.add(rimLight);

  const fillLight = new THREE.PointLight(0xffe8c8, 0.45, 6);
  fillLight.position.set(0.5, 0.6, 2.2);
  scene.add(fillLight);

  const box = new THREE.Box3();
  const center = new THREE.Vector3();
  const dim = new THREE.Vector3();
  const queue = buildPriorityQueue();

  let cursor = 0;
  let renderedSinceEmit = 0;

  const renderSingleTask = (task: ThumbTask): void => {
    if (task.kind === 'item') {
      const model = createItemModel(task.def.id);
      box.setFromObject(model);
      box.getCenter(center);
      box.getSize(dim);
      const maxDim = Math.max(dim.x, dim.y, dim.z, 0.45);
      const scale = 0.88 / maxDim;

      const holder = new THREE.Group();
      model.position.set(-center.x, -box.min.y, -center.z);
      holder.add(model);
      holder.scale.setScalar(scale);
      holder.rotation.y = -0.35;

      const fittedH = dim.y * scale;
      camera.position.set(1.45, 1.12, 1.72);
      camera.lookAt(0, fittedH * 0.48, 0);

      scene.add(holder);
      renderer.clear();
      renderer.render(scene, camera);
      ITEM_THUMB_URLS[task.def.id] = encodeThumbnail();
      scene.remove(holder);
      disposeObject3D(holder);
    } else {
      const decor = task.def;
      const model = createDecorationModel(decor.id, true);
      box.setFromObject(model);
      box.getCenter(center);
      box.getSize(dim);

      const holder = new THREE.Group();
      model.position.set(-center.x, -box.min.y, -center.z);
      holder.add(model);

      if (decor.category === 'rug') {
        const maxSpan = Math.max(dim.x, dim.z, 0.5);
        const scale = 0.96 / maxSpan;
        holder.scale.setScalar(scale);
        holder.rotation.y = -0.18;
        camera.position.set(0.28, 1.92, 1.08);
        camera.lookAt(0, 0.01, 0);
      } else if (decor.category === 'wall') {
        const maxSpan = Math.max(dim.x, dim.y, 0.5);
        const scale = 0.96 / maxSpan;
        holder.scale.setScalar(scale);
        holder.rotation.y = -0.14;
        const fittedH = dim.y * scale;
        camera.position.set(0.38, fittedH * 0.52 + 0.14, 2.26);
        camera.lookAt(0, fittedH * 0.5, 0);
      } else {
        const maxDim = Math.max(dim.x, dim.y, dim.z, 0.45);
        const scale = 0.9 / maxDim;
        holder.scale.setScalar(scale);
        holder.rotation.y = -0.34;
        const fittedH = dim.y * scale;
        camera.position.set(1.42, 1.06, 1.82);
        camera.lookAt(0, fittedH * 0.48, 0);
      }

      scene.add(holder);
      renderer.clear();
      renderer.render(scene, camera);
      DECOR_THUMB_URLS[decor.id] = encodeThumbnail();
      scene.remove(holder);
      disposeObject3D(holder);
    }
  };

  const cleanup = () => {
    disposeSceneChildren(scene);
    renderer.renderLists.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
    renderCompleted = true;
    notifyBatch();
    completionListeners.clear();
  };

  const processSlice = () => {
    const sliceStart = performance.now();
    let countInSlice = 0;

    while (cursor < queue.length && countInSlice < 5) {
      renderSingleTask(queue[cursor++]);
      countInSlice += 1;
      renderedSinceEmit += 1;
      if (performance.now() - sliceStart >= 10) {
        break;
      }
    }

    if (cursor >= queue.length) {
      cleanup();
      return;
    }

    if (renderedSinceEmit >= 12) {
      renderedSinceEmit = 0;
      notifyBatch();
    }

    scheduleChunk(processSlice);
  };

  // Start after first main-scene frame settles so initial TTI stays instant!
  scheduleChunk(processSlice);
}
