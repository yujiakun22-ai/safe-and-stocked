import * as THREE from 'three';

const TEXTURE_SLOTS = [
  'map',
  'emissiveMap',
  'alphaMap',
  'roughnessMap',
  'metalnessMap',
  'normalMap',
  'bumpMap',
  'aoMap',
  'lightMap',
  'envMap',
  'specularMap',
] as const;

/**
 * Marks a Three.js GPU resource (geometry, material, or texture) as shared/cached
 * so recursive disposal helpers will never accidentally destroy it while in use elsewhere.
 */
export function markShared<T extends THREE.BufferGeometry | THREE.Material | THREE.Texture>(resource: T): T {
  resource.userData.shared = true;
  return resource;
}

/**
 * Marks every geometry, material, and material texture inside an Object3D subtree as shared.
 */
export function markSubtreeShared(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const anyObj = obj as THREE.Object3D & {
      geometry?: THREE.BufferGeometry;
      material?: THREE.Material | THREE.Material[];
    };
    if (anyObj.geometry) {
      anyObj.geometry.userData.shared = true;
    }
    if (anyObj.material) {
      const mats = Array.isArray(anyObj.material) ? anyObj.material : [anyObj.material];
      for (const m of mats) {
        if (!m) continue;
        m.userData.shared = true;
        const rec = m as unknown as Record<string, unknown>;
        for (const slot of TEXTURE_SLOTS) {
          const tex = rec[slot];
          if (tex instanceof THREE.Texture) {
            tex.userData.shared = true;
          }
        }
      }
    }
  });
}

/**
 * Recursively disposes all non-shared BufferGeometries, Materials, Textures,
 * InstancedMeshes, and Light shadow maps under an Object3D.
 * Safe to invoke on trees containing shared prototype meshes or cached CanvasTextures.
 */
export function disposeObject3D(root: THREE.Object3D): void {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();
  const instancedMeshes: THREE.InstancedMesh[] = [];
  const lights: THREE.Light[] = [];

  root.traverse((obj) => {
    if (obj instanceof THREE.InstancedMesh && !obj.userData?.shared) {
      instancedMeshes.push(obj);
    }
    if (obj instanceof THREE.Light && !obj.userData?.shared) {
      lights.push(obj);
    }
    const anyObj = obj as THREE.Object3D & {
      geometry?: THREE.BufferGeometry;
      material?: THREE.Material | THREE.Material[];
    };
    if (anyObj.geometry && !anyObj.geometry.userData?.shared) {
      geometries.add(anyObj.geometry);
    }
    if (anyObj.material) {
      const mats = Array.isArray(anyObj.material) ? anyObj.material : [anyObj.material];
      for (const m of mats) {
        if (!m || m.userData?.shared) continue;
        materials.add(m);
        const rec = m as unknown as Record<string, unknown>;
        for (const slot of TEXTURE_SLOTS) {
          const tex = rec[slot];
          if (tex instanceof THREE.Texture && !tex.userData?.shared) {
            textures.add(tex);
          }
        }
      }
    }
  });

  for (const light of lights) {
    const shadow = (light as THREE.Light & { shadow?: THREE.LightShadow | null }).shadow;
    if (shadow) {
      shadow.map?.dispose();
      shadow.map = null;
      shadow.mapPass?.dispose();
      shadow.mapPass = null;
    }
    light.dispose();
  }
  for (const inst of instancedMeshes) {
    inst.dispose();
  }
  for (const tex of textures) {
    tex.dispose();
  }
  for (const mat of materials) {
    mat.dispose();
  }
  for (const geo of geometries) {
    geo.dispose();
  }
}

/**
 * Recursively disposes every child under `parent` (skipping shared resources) and clears `parent`.
 */
export function disposeSceneChildren(parent: THREE.Object3D): void {
  for (const child of parent.children) {
    disposeObject3D(child);
  }
  parent.clear();
}
