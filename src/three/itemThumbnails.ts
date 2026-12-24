import * as THREE from 'three';
import { DECORATIONS, type DecorationId } from '../data/decorations';
import { ITEMS, type ItemId } from '../data/items';
import { createDecorationModel } from './decorationModels';
import { createItemModel } from './itemModels';

export const ITEM_THUMB_URLS: Record<ItemId, string> = {} as Record<ItemId, string>;
export const DECOR_THUMB_URLS: Record<DecorationId, string> = {} as Record<DecorationId, string>;

/**
 * Renders studio-lit, anti-aliased, transparent 144x144 3D miniature portraits for all supplies
 * and all 20 safe-house decorations using an ephemeral Three.js WebGL context disposed after boot.
 */
export function renderAllItemThumbnails(): void {
  const size = 144;
  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: true,
    preserveDrawingBuffer: true,
  });
  renderer.setSize(size, size, false);
  renderer.setPixelRatio(1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.18;

  const scene = new THREE.Scene();

  // Isometric-ish 3/4 toy showcase camera
  const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 20);
  camera.position.set(1.45, 1.12, 1.72);
  camera.lookAt(0, 0.25, 0);

  // Soft 3-point luxury blind-box studio lighting (warm key + cool cyan fridge rim + soft fill)
  scene.add(new THREE.HemisphereLight(0xd9f0ff, 0x453528, 1.25));

  const keyLight = new THREE.DirectionalLight(0xfff1d6, 2.2);
  keyLight.position.set(2.5, 4.0, 2.8);
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight(0x88e0ff, 1.35);
  rimLight.position.set(-2.6, 2.4, -1.8);
  scene.add(rimLight);

  const fillLight = new THREE.PointLight(0xffb866, 0.7, 6);
  fillLight.position.set(0.5, 0.6, 2.2);
  scene.add(fillLight);

  for (const item of ITEMS) {
    const model = createItemModel(item.id);
    // Center bounding box cleanly in frame
    const box = new THREE.Box3().setFromObject(model);
    const center = box.getCenter(new THREE.Vector3());
    const dim = box.getSize(new THREE.Vector3());
    const maxDim = Math.max(dim.x, dim.y, dim.z, 0.45);
    const scale = 0.88 / maxDim;

    const holder = new THREE.Group();
    model.position.set(-center.x, -box.min.y, -center.z);
    holder.add(model);
    holder.scale.setScalar(scale);
    holder.rotation.y = -0.35;

    const fittedH = dim.y * scale;
    camera.lookAt(0, fittedH * 0.48, 0);

    scene.add(holder);
    renderer.clear();
    renderer.render(scene, camera);
    ITEM_THUMB_URLS[item.id] = renderer.domElement.toDataURL('image/png');
    scene.remove(holder);
  }

  // Render all 20 safe-house decorations with category-tailored framing
  for (const decor of DECORATIONS) {
    const model = createDecorationModel(decor.id, true);
    const box = new THREE.Box3().setFromObject(model);
    const center = box.getCenter(new THREE.Vector3());
    const dim = box.getSize(new THREE.Vector3());

    const holder = new THREE.Group();
    model.position.set(-center.x, -box.min.y, -center.z);
    holder.add(model);

    if (decor.category === 'rug') {
      // High-angle tabletop showcase so flat rug weaves & patterns fill the frame crisply
      const maxSpan = Math.max(dim.x, dim.z, 0.5);
      const scale = 0.96 / maxSpan;
      holder.scale.setScalar(scale);
      holder.rotation.y = -0.18;
      camera.position.set(0.28, 1.92, 1.08);
      camera.lookAt(0, 0.01, 0);
    } else if (decor.category === 'wall') {
      // Clean near-frontal 3/4 gallery framing for wall posters, neon signs & fairy canopies
      const maxSpan = Math.max(dim.x, dim.y, 0.5);
      const scale = 0.96 / maxSpan;
      holder.scale.setScalar(scale);
      holder.rotation.y = -0.14;
      const fittedH = dim.y * scale;
      camera.position.set(0.38, fittedH * 0.52 + 0.14, 2.26);
      camera.lookAt(0, fittedH * 0.5, 0);
    } else {
      // Classic cozy blind-box 3/4 portrait for furniture & glowing tabletop accents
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
    DECOR_THUMB_URLS[decor.id] = renderer.domElement.toDataURL('image/png');
    scene.remove(holder);
  }

  renderer.dispose();
}
