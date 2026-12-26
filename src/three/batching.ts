import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { markShared } from './dispose';

export interface BatchOptions {
  convertToLambert?: boolean;
  markAsShared?: boolean;
  preserveShadows?: boolean;
}

const lambertCache = new WeakMap<THREE.Material, THREE.Material>();

/**
 * Converts a low-metalness MeshStandardMaterial / MeshPhysicalMaterial (without
 * PBR surface maps) into a lightweight MeshLambertMaterial, preserving visual
 * settings and caching the result in a WeakMap so shared materials remain shared.
 */
export function convertMaterialToLambert(mat: THREE.Material): THREE.Material {
  if (!(mat instanceof THREE.MeshStandardMaterial)) {
    return mat;
  }

  if (mat.metalness > 0.35 || mat.normalMap || mat.roughnessMap || mat.metalnessMap) {
    return mat;
  }

  const cached = lambertCache.get(mat);
  if (cached) {
    return cached;
  }

  const lambert = new THREE.MeshLambertMaterial({
    name: mat.name,
    color: mat.color.clone(),
    map: mat.map,
    emissive: mat.emissive.clone(),
    emissiveIntensity: mat.emissiveIntensity,
    emissiveMap: mat.emissiveMap,
    transparent: mat.transparent,
    opacity: mat.opacity,
    alphaMap: mat.alphaMap,
    alphaTest: mat.alphaTest,
    side: mat.side,
    depthWrite: mat.depthWrite,
    depthTest: mat.depthTest,
    blending: mat.blending,
    fog: mat.fog,
    flatShading: mat.flatShading,
    vertexColors: mat.vertexColors,
    toneMapped: mat.toneMapped,
    wireframe: mat.wireframe,
    polygonOffset: mat.polygonOffset,
    polygonOffsetFactor: mat.polygonOffsetFactor,
    polygonOffsetUnits: mat.polygonOffsetUnits,
    visible: mat.visible,
  });

  if (mat.userData?.shared) {
    markShared(lambert);
  }
  if (mat.userData?.noDedupe === true) {
    lambert.userData.noDedupe = true;
  }

  lambertCache.set(mat, lambert);
  return lambert;
}

/**
 * Computes a deduplication bucket key for a material. Plain MeshStandardMaterial
 * and MeshLambertMaterial instances without custom shader hooks share buckets when
 * their visual properties and texture UUIDs match; all other materials key by UUID.
 */
function getMaterialBucketKey(mat: THREE.Material): string {
  if (
    mat.userData?.noDedupe === true ||
    mat.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile ||
    (mat.clippingPlanes && mat.clippingPlanes.length > 0) ||
    (mat.defines && Object.keys(mat.defines).length > 0)
  ) {
    return `uuid:${mat.uuid}`;
  }

  const polyKey = mat.polygonOffset ? `${mat.polygonOffsetFactor}:${mat.polygonOffsetUnits}` : '0';

  if (mat.type === 'MeshStandardMaterial' && mat instanceof THREE.MeshStandardMaterial) {
    return [
      'std',
      mat.color.getHexString(),
      mat.emissive.getHexString(),
      mat.emissiveIntensity.toFixed(4),
      mat.roughness.toFixed(4),
      mat.metalness.toFixed(4),
      mat.transparent ? 1 : 0,
      mat.opacity.toFixed(4),
      mat.alphaTest.toFixed(4),
      mat.side,
      mat.depthWrite ? 1 : 0,
      mat.depthTest ? 1 : 0,
      mat.blending,
      mat.fog ? 1 : 0,
      mat.flatShading ? 1 : 0,
      mat.vertexColors ? 1 : 0,
      mat.toneMapped ? 1 : 0,
      mat.wireframe ? 1 : 0,
      polyKey,
      mat.map?.uuid ?? '',
      mat.emissiveMap?.uuid ?? '',
      mat.alphaMap?.uuid ?? '',
      mat.roughnessMap?.uuid ?? '',
      mat.metalnessMap?.uuid ?? '',
      mat.normalMap ? `${mat.normalMap.uuid}:${mat.normalScale.x.toFixed(3)},${mat.normalScale.y.toFixed(3)}` : '',
      mat.bumpMap ? `${mat.bumpMap.uuid}:${mat.bumpScale.toFixed(3)}` : '',
      mat.aoMap ? `${mat.aoMap.uuid}:${mat.aoMapIntensity.toFixed(3)}` : '',
      mat.lightMap ? `${mat.lightMap.uuid}:${mat.lightMapIntensity.toFixed(3)}` : '',
      mat.envMap ? `${mat.envMap.uuid}:${mat.envMapIntensity.toFixed(3)}` : '',
    ].join('|');
  }

  if (mat.type === 'MeshLambertMaterial' && mat instanceof THREE.MeshLambertMaterial) {
    return [
      'lam',
      mat.color.getHexString(),
      mat.emissive.getHexString(),
      mat.emissiveIntensity.toFixed(4),
      mat.transparent ? 1 : 0,
      mat.opacity.toFixed(4),
      mat.alphaTest.toFixed(4),
      mat.side,
      mat.depthWrite ? 1 : 0,
      mat.depthTest ? 1 : 0,
      mat.blending,
      mat.fog ? 1 : 0,
      mat.flatShading ? 1 : 0,
      mat.vertexColors ? 1 : 0,
      mat.toneMapped ? 1 : 0,
      mat.wireframe ? 1 : 0,
      polyKey,
      mat.map?.uuid ?? '',
      mat.emissiveMap?.uuid ?? '',
      mat.alphaMap?.uuid ?? '',
      mat.specularMap?.uuid ?? '',
      mat.normalMap ? `${mat.normalMap.uuid}:${mat.normalScale.x.toFixed(3)},${mat.normalScale.y.toFixed(3)}` : '',
      mat.bumpMap ? `${mat.bumpMap.uuid}:${mat.bumpScale.toFixed(3)}` : '',
      mat.aoMap ? `${mat.aoMap.uuid}:${mat.aoMapIntensity.toFixed(3)}` : '',
      mat.lightMap ? `${mat.lightMap.uuid}:${mat.lightMapIntensity.toFixed(3)}` : '',
      mat.envMap ? `${mat.envMap.uuid}:${mat.reflectivity.toFixed(3)}:${mat.combine}` : '',
    ].join('|');
  }

  return `uuid:${mat.uuid}`;
}

/**
 * Reverses triangle winding order on a non-indexed BufferGeometry when baked from
 * a negative-determinant (mirrored) transform so front/back face culling stays valid.
 */
function flipNonIndexedWinding(geom: THREE.BufferGeometry): void {
  for (const attr of Object.values(geom.attributes)) {
    const itemSize = attr.itemSize;
    const triLimit = attr.count - (attr.count % 3);
    if (attr instanceof THREE.InterleavedBufferAttribute) {
      for (let i = 0; i < triLimit; i += 3) {
        const i1 = i + 1;
        const i2 = i + 2;
        for (let c = 0; c < itemSize; c++) {
          const tmp = attr.getComponent(i1, c);
          attr.setComponent(i1, c, attr.getComponent(i2, c));
          attr.setComponent(i2, c, tmp);
        }
      }
    } else {
      const arr = attr.array as Float32Array;
      for (let i = 0; i < triLimit; i += 3) {
        const o1 = (i + 1) * itemSize;
        const o2 = (i + 2) * itemSize;
        for (let c = 0; c < itemSize; c++) {
          const tmp = arr[o1 + c];
          arr[o1 + c] = arr[o2 + c];
          arr[o2 + c] = tmp;
        }
      }
    }
    attr.needsUpdate = true;
  }
}

/**
 * Ensures an attribute is stored as a non-interleaved, non-normalized Float32 BufferAttribute.
 */
function ensureFloat32Attribute(geom: THREE.BufferGeometry, name: string): void {
  const attr = geom.getAttribute(name);
  if (!attr) return;
  if (
    !(attr instanceof THREE.InterleavedBufferAttribute) &&
    attr.array instanceof Float32Array &&
    !attr.normalized
  ) {
    return;
  }
  const itemSize = attr.itemSize;
  const out = new Float32Array(attr.count * itemSize);
  for (let i = 0; i < attr.count; i++) {
    for (let c = 0; c < itemSize; c++) {
      out[i * itemSize + c] = attr.getComponent(i, c);
    }
  }
  geom.setAttribute(name, new THREE.BufferAttribute(out, itemSize, false));
}

/**
 * Normalizes attributes across every geometry in a merge bucket so mergeGeometries
 * always sees an identical set of compatible attributes:
 * - Always preserves `position` and `normal` (computed if absent).
 * - Fills `uv` with zeros only when at least one geometry in the bucket has `uv`.
 * - Drops any extra attributes (`color`, `tangent`, `uv1`, etc.) unless every
 *   geometry in the bucket provides them with matching itemSize/normalized/type.
 */
function normalizeGeometriesForMerge(geoms: THREE.BufferGeometry[]): void {
  let anyHasUv = false;
  const allAttrNames = new Set<string>();

  for (const g of geoms) {
    if (!g.hasAttribute('normal')) {
      g.computeVertexNormals();
    }
    ensureFloat32Attribute(g, 'position');
    ensureFloat32Attribute(g, 'normal');

    if (g.hasAttribute('uv')) {
      anyHasUv = true;
    }

    for (const name of Object.keys(g.attributes)) {
      allAttrNames.add(name);
    }
  }

  if (anyHasUv) {
    for (const g of geoms) {
      if (!g.hasAttribute('uv')) {
        const count = g.getAttribute('position').count;
        g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
      } else {
        ensureFloat32Attribute(g, 'uv');
      }
    }
  }

  for (const name of allAttrNames) {
    if (name === 'position' || name === 'normal') continue;
    if (name === 'uv' && anyHasUv) continue;

    let compatible = true;
    const first = geoms[0].getAttribute(name);
    if (!first || first instanceof THREE.InterleavedBufferAttribute) {
      compatible = false;
    } else {
      for (let i = 1; i < geoms.length; i++) {
        const other = geoms[i].getAttribute(name);
        if (
          !other ||
          other instanceof THREE.InterleavedBufferAttribute ||
          other.itemSize !== first.itemSize ||
          other.normalized !== first.normalized ||
          other.gpuType !== first.gpuType ||
          other.array.constructor !== first.array.constructor
        ) {
          compatible = false;
          break;
        }
      }
    }

    if (!compatible) {
      for (const g of geoms) {
        if (g.hasAttribute(name)) {
          g.deleteAttribute(name);
        }
      }
    }
  }
}

/**
 * Merges static visible THREE.Mesh descendants of `root` into draw-call-batched meshes
 * grouped by material and shadow flags. Skips any subtree marked `userData.noMerge === true`,
 * any hidden node (`visible === false`), InstancedMesh, SkinnedMesh, and multi-material meshes.
 */
export function mergeStaticSubtree<T extends THREE.Object3D>(
  root: T,
  options: BatchOptions = {}
): T {
  if (root.userData?.noMerge === true) {
    return root;
  }

  const convertToLambert = options.convertToLambert === true;
  const markAsShared = options.markAsShared === true;
  const preserveShadows = options.preserveShadows !== false;

  root.updateMatrixWorld(true);
  const invRoot = root.matrixWorld.clone().invert();

  const collected: THREE.Mesh[] = [];
  const walk = (node: THREE.Object3D): void => {
    if (!node.visible || node.userData?.noMerge === true) {
      return;
    }
    if (node instanceof THREE.InstancedMesh || node instanceof THREE.SkinnedMesh) {
      return;
    }

    if (node instanceof THREE.Mesh) {
      const geom = node.geometry;
      const material = node.material;
      if (
        geom instanceof THREE.BufferGeometry &&
        geom.hasAttribute('position') &&
        geom.getAttribute('position').count > 0 &&
        Object.keys(geom.morphAttributes).length === 0 &&
        material instanceof THREE.Material &&
        !Array.isArray(material)
      ) {
        collected.push(node);
      }
    }

    const children = node.children;
    for (let i = 0; i < children.length; i++) {
      walk(children[i]);
    }
  };

  for (let i = 0; i < root.children.length; i++) {
    walk(root.children[i]);
  }

  if (collected.length === 0) {
    return root;
  }

  interface MergeBucket {
    material: THREE.Material;
    castShadow: boolean;
    receiveShadow: boolean;
    renderOrder: number;
    meshes: THREE.Mesh[];
  }

  const buckets = new Map<string, MergeBucket>();

  for (const mesh of collected) {
    const origMat = mesh.material as THREE.Material;
    const finalMat = convertToLambert ? convertMaterialToLambert(origMat) : origMat;
    const matKey = getMaterialBucketKey(finalMat);
    const castFlag = preserveShadows ? (mesh.castShadow ? 1 : 0) : 0;
    const recvFlag = preserveShadows ? (mesh.receiveShadow ? 1 : 0) : 0;
    const roKey = mesh.renderOrder !== 0 ? `|ro:${mesh.renderOrder}` : '';
    const bucketKey = `${matKey}|${castFlag}|${recvFlag}${roKey}`;

    let bucket = buckets.get(bucketKey);
    if (!bucket) {
      bucket = {
        material: finalMat,
        castShadow: mesh.castShadow,
        receiveShadow: mesh.receiveShadow,
        renderOrder: mesh.renderOrder,
        meshes: [],
      };
      buckets.set(bucketKey, bucket);
    } else if (!preserveShadows) {
      bucket.castShadow = bucket.castShadow || mesh.castShadow;
      bucket.receiveShadow = bucket.receiveShadow || mesh.receiveShadow;
    }
    bucket.meshes.push(mesh);
  }

  const candidateDisposeGeos = new Set<THREE.BufferGeometry>();
  const relMatrix = new THREE.Matrix4();

  for (const bucket of buckets.values()) {
    if (bucket.meshes.length < 2) {
      const single = bucket.meshes[0];
      if (convertToLambert && single.material !== bucket.material) {
        single.material = bucket.material;
      }
      if (markAsShared) {
        markShared(single.geometry);
        markShared(bucket.material);
      }
      continue;
    }

    const preparedGeoms: THREE.BufferGeometry[] = [];
    let prepareFailed = false;

    for (const mesh of bucket.meshes) {
      const rawGeo = mesh.geometry;
      let geom: THREE.BufferGeometry;
      try {
        geom = rawGeo.index ? rawGeo.toNonIndexed() : rawGeo.clone();
      } catch {
        prepareFailed = true;
        break;
      }
      geom.clearGroups();
      geom.morphAttributes = {};
      geom.morphTargetsRelative = false;

      relMatrix.multiplyMatrices(invRoot, mesh.matrixWorld);
      geom.applyMatrix4(relMatrix);

      if (relMatrix.determinant() < 0) {
        flipNonIndexedWinding(geom);
      }

      if (!geom.hasAttribute('normal')) {
        geom.computeVertexNormals();
      }

      preparedGeoms.push(geom);
    }

    if (prepareFailed || preparedGeoms.length < 2) {
      for (const g of preparedGeoms) {
        g.dispose();
      }
      continue;
    }

    normalizeGeometriesForMerge(preparedGeoms);

    const mergedGeo = mergeGeometries(preparedGeoms, false) as THREE.BufferGeometry | null;
    for (const g of preparedGeoms) {
      g.dispose();
    }

    if (!mergedGeo) {
      if (convertToLambert) {
        for (const mesh of bucket.meshes) {
          mesh.material = bucket.material;
        }
      }
      continue;
    }

    mergedGeo.computeBoundingBox();
    mergedGeo.computeBoundingSphere();

    const mergedMesh = new THREE.Mesh(mergedGeo, bucket.material);
    mergedMesh.castShadow = bucket.castShadow;
    mergedMesh.receiveShadow = bucket.receiveShadow;
    mergedMesh.renderOrder = bucket.renderOrder;
    mergedMesh.name = 'merged_static_batch';

    if (markAsShared) {
      markShared(mergedGeo);
      markShared(bucket.material);
    }

    for (const mesh of bucket.meshes) {
      // Preserve any unmerged/hidden/noMerge child attached directly to a merged mesh
      while (mesh.children.length > 0) {
        root.attach(mesh.children[0]);
      }
      if (!mesh.geometry.userData?.shared) {
        candidateDisposeGeos.add(mesh.geometry);
      }
      mesh.parent?.remove(mesh);
    }

    root.add(mergedMesh);
  }

  // Only dispose non-shared source geometries no longer referenced by any remaining object in root
  if (candidateDisposeGeos.size > 0) {
    const stillUsedGeos = new Set<THREE.BufferGeometry>();
    root.traverse((obj) => {
      const geo = (obj as THREE.Object3D & { geometry?: THREE.BufferGeometry }).geometry;
      if (geo instanceof THREE.BufferGeometry) {
        stillUsedGeos.add(geo);
      }
    });
    for (const geo of candidateDisposeGeos) {
      if (!geo.userData?.shared && !stillUsedGeos.has(geo)) {
        geo.dispose();
      }
    }
  }

  return root;
}

/**
 * Creates a triangle-budget-friendly rounded box geometry by clamping subdivision
 * segments (<= 2) and falling back to a plain BoxGeometry for tiny bevels/parts.
 */
export function optimizeRoundedBox(
  w: number,
  h: number,
  d: number,
  segments: number,
  radius: number
): THREE.BufferGeometry {
  const minDim = Math.min(w, h, d);
  const maxDim = Math.max(w, h, d);
  const clampedRadius = Math.min(radius, minDim * 0.5);

  if (segments <= 0 || clampedRadius <= 0.008 || maxDim <= 0.12) {
    return new THREE.BoxGeometry(w, h, d);
  }

  const clampedSegments = Math.max(1, Math.min(Math.round(segments), 2));
  return new RoundedBoxGeometry(w, h, d, clampedSegments, clampedRadius);
}
