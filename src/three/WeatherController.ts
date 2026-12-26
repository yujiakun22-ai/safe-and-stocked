import * as THREE from 'three';
import type { WeatherVisualMode } from '../data/disasters';

export interface WeatherZoneConfig {
  scene: THREE.Scene;
  parent: THREE.Object3D;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  maxY: number;
  particleCount: number;
  ambientHemi?: THREE.HemisphereLight;
  sunDir?: THREE.DirectionalLight;
  isOccluded?: (x: number, z: number) => boolean;
  streetLights?: THREE.PointLight[];
  puddleMeshes?: THREE.Mesh[];
  onLightningFlash?: () => void;
}

interface StreetLightRecord {
  light: THREE.PointLight;
  baseColor: THREE.Color;
  baseIntensity: number;
}

interface PuddleMaterialRecord {
  mat: THREE.Material;
  baseColor?: THREE.Color;
  baseRoughness?: number;
  baseMetalness?: number;
  baseOpacity?: number;
  baseEmissive?: THREE.Color;
  baseEmissiveIntensity?: number;
}

interface RainParticle {
  x: number;
  y: number;
  z: number;
  scaleY: number;
  speed: number;
}

interface SnowParticle {
  x: number;
  y: number;
  z: number;
  rotX: number;
  rotY: number;
  rotZ: number;
  scale: number;
  fallSpeed: number;
  driftX: number;
  swayAmpX: number;
  swayAmpZ: number;
  swayFreq: number;
  phase: number;
  rotSpeedX: number;
  rotSpeedY: number;
}

interface DustParticle {
  x: number;
  y: number;
  z: number;
  rotX: number;
  rotY: number;
  rotZ: number;
  sx: number;
  sy: number;
  sz: number;
  driftX: number;
  driftZ: number;
  bobAmp: number;
  bobFreq: number;
  phase: number;
  baseY: number;
  rotSpeed: number;
}

type ActiveParticleKind = 'none' | 'rain' | 'snow' | 'dust';

interface WeatherPalette {
  skyHex: number;
  fogHex: number;
  fogDensity: number;
  hemiSkyHex: number | null; // null => restore initial base color
  hemiGroundHex: number | null;
  hemiIntensityMult: number;
  sunHex: number | null;
  sunIntensityMult: number;
  streetLightHex: number;
  streetLightIntensityMult: number;
  mistVisible: boolean;
  mistHex: number;
  mistOpacity: number;
  mistPulseAmp: number;
  puddlesVisible: boolean;
  puddleHex: number;
  puddleRoughness: number;
  puddleMetalness: number;
  puddleOpacity: number;
  puddleEmissiveHex: number;
  puddleEmissiveIntensity: number;
  particles: ActiveParticleKind;
  rainHex: number;
  rainHdrScale: number;
  rainOpacity: number;
  rainSpeedMult: number;
  rainSlantZ: number;
}

const LIGHTNING_FLASH_DURATION = 0.22;
const LIGHTNING_MIN_INTERVAL = 5.0;
const LIGHTNING_MAX_INTERVAL = 8.5;
const LIGHTNING_COLOR = new THREE.Color(0xeaf6ff);
const LIGHTNING_GROUND_COLOR = new THREE.Color(0x6382ad);

const WEATHER_PALETTES: Record<WeatherVisualMode, WeatherPalette> = {
  clear_pre: {
    skyHex: 0x182232,
    fogHex: 0x182232,
    fogDensity: 0.0085,
    hemiSkyHex: null,
    hemiGroundHex: null,
    hemiIntensityMult: 1.0,
    sunHex: null,
    sunIntensityMult: 1.04,
    streetLightHex: 0xffe4b8,
    streetLightIntensityMult: 0.72,
    mistVisible: false,
    mistHex: 0x62b2ff,
    mistOpacity: 0.0,
    mistPulseAmp: 0,
    puddlesVisible: false,
    puddleHex: 0x325a82,
    puddleRoughness: 0.05,
    puddleMetalness: 0.36,
    puddleOpacity: 0.78,
    puddleEmissiveHex: 0x000000,
    puddleEmissiveIntensity: 0,
    particles: 'none',
    rainHex: 0xa8dcff,
    rainHdrScale: 1.0,
    rainOpacity: 0.48,
    rainSpeedMult: 1.0,
    rainSlantZ: -0.14,
  },
  rain_calm: {
    skyHex: 0x121b28,
    fogHex: 0x121b28,
    fogDensity: 0.01,
    hemiSkyHex: 0x74b4eb,
    hemiGroundHex: 0x1b2738,
    hemiIntensityMult: 0.94,
    sunHex: 0xa4ceff,
    sunIntensityMult: 0.84,
    streetLightHex: 0x63b5ff,
    streetLightIntensityMult: 1.15,
    mistVisible: true,
    mistHex: 0x62b2ff,
    mistOpacity: 0.09,
    mistPulseAmp: 0,
    puddlesVisible: true,
    puddleHex: 0x325a82,
    puddleRoughness: 0.05,
    puddleMetalness: 0.38,
    puddleOpacity: 0.78,
    puddleEmissiveHex: 0x000000,
    puddleEmissiveIntensity: 0,
    particles: 'rain',
    rainHex: 0xa8dcff,
    rainHdrScale: 1.0,
    rainOpacity: 0.48,
    rainSpeedMult: 1.0,
    rainSlantZ: -0.14,
  },
  blizzard: {
    skyHex: 0x142436,
    fogHex: 0x1b344d,
    fogDensity: 0.013,
    hemiSkyHex: 0xc2eeff,
    hemiGroundHex: 0x263d54,
    hemiIntensityMult: 1.08,
    sunHex: 0xdcf6ff,
    sunIntensityMult: 0.94,
    streetLightHex: 0xb8eeff,
    streetLightIntensityMult: 1.12,
    mistVisible: true,
    mistHex: 0xd2f3ff,
    mistOpacity: 0.15,
    mistPulseAmp: 0.015,
    puddlesVisible: true,
    puddleHex: 0x9be2ff,
    puddleRoughness: 0.14,
    puddleMetalness: 0.24,
    puddleOpacity: 0.86,
    puddleEmissiveHex: 0x4ca6cc,
    puddleEmissiveIntensity: 0.2,
    particles: 'snow',
    rainHex: 0xa8dcff,
    rainHdrScale: 1.0,
    rainOpacity: 0.48,
    rainSpeedMult: 1.0,
    rainSlantZ: -0.14,
  },
  blackout: {
    skyHex: 0x070b14,
    fogHex: 0x070b14,
    fogDensity: 0.014,
    hemiSkyHex: 0x243552,
    hemiGroundHex: 0x0b101a,
    hemiIntensityMult: 0.36,
    sunHex: 0x4e6e9c,
    sunIntensityMult: 0.28,
    streetLightHex: 0x63b5ff,
    streetLightIntensityMult: 0,
    mistVisible: true,
    mistHex: 0x1b2944,
    mistOpacity: 0.12,
    mistPulseAmp: 0,
    puddlesVisible: true,
    puddleHex: 0x1b304a,
    puddleRoughness: 0.04,
    puddleMetalness: 0.48,
    puddleOpacity: 0.8,
    puddleEmissiveHex: 0x000000,
    puddleEmissiveIntensity: 0,
    particles: 'rain',
    rainHex: 0x7aa4d6,
    rainHdrScale: 1.05,
    rainOpacity: 0.56,
    rainSpeedMult: 1.32,
    rainSlantZ: -0.22,
  },
  drought: {
    skyHex: 0x261c15,
    fogHex: 0x2b1e15,
    fogDensity: 0.012,
    hemiSkyHex: 0xffcc8f,
    hemiGroundHex: 0x4a311d,
    hemiIntensityMult: 0.96,
    sunHex: 0xffc785,
    sunIntensityMult: 1.1,
    streetLightHex: 0xffb866,
    streetLightIntensityMult: 0.65,
    mistVisible: true,
    mistHex: 0xd99e5b,
    mistOpacity: 0.11,
    mistPulseAmp: 0.012,
    puddlesVisible: false,
    puddleHex: 0x325a82,
    puddleRoughness: 0.05,
    puddleMetalness: 0.36,
    puddleOpacity: 0.78,
    puddleEmissiveHex: 0x000000,
    puddleEmissiveIntensity: 0,
    particles: 'dust',
    rainHex: 0xa8dcff,
    rainHdrScale: 1.0,
    rainOpacity: 0.48,
    rainSpeedMult: 1.0,
    rainSlantZ: -0.14,
  },
  acid_rain: {
    skyHex: 0x0e1f18,
    fogHex: 0x10291e,
    fogDensity: 0.0135,
    hemiSkyHex: 0x6be07d,
    hemiGroundHex: 0x132b1c,
    hemiIntensityMult: 0.88,
    sunHex: 0x90f598,
    sunIntensityMult: 0.8,
    streetLightHex: 0x7dff8a,
    streetLightIntensityMult: 1.15,
    mistVisible: true,
    mistHex: 0x5cff68,
    mistOpacity: 0.15,
    mistPulseAmp: 0.045,
    puddlesVisible: true,
    puddleHex: 0x4bd662,
    puddleRoughness: 0.06,
    puddleMetalness: 0.28,
    puddleOpacity: 0.84,
    puddleEmissiveHex: 0x42ff60,
    puddleEmissiveIntensity: 1.15,
    particles: 'rain',
    rainHex: 0x8cff66,
    rainHdrScale: 1.65,
    rainOpacity: 0.66,
    rainSpeedMult: 0.94,
    rainSlantZ: -0.11,
  },
  blood_moon: {
    skyHex: 0x210b13,
    fogHex: 0x290d17,
    fogDensity: 0.0125,
    hemiSkyHex: 0xcc4b60,
    hemiGroundHex: 0x2b0e17,
    hemiIntensityMult: 0.82,
    sunHex: 0xff6b7a,
    sunIntensityMult: 0.88,
    streetLightHex: 0xff5268,
    streetLightIntensityMult: 1.16,
    mistVisible: true,
    mistHex: 0xd92e4b,
    mistOpacity: 0.13,
    mistPulseAmp: 0.018,
    puddlesVisible: true,
    puddleHex: 0x6e2030,
    puddleRoughness: 0.05,
    puddleMetalness: 0.42,
    puddleOpacity: 0.82,
    puddleEmissiveHex: 0x52101f,
    puddleEmissiveIntensity: 0.36,
    particles: 'rain',
    rainHex: 0xff7a88,
    rainHdrScale: 1.22,
    rainOpacity: 0.56,
    rainSpeedMult: 1.12,
    rainSlantZ: -0.17,
  },
};

function evaluateLightningEnvelope(u: number): number {
  if (u <= 0 || u >= 1) return 0;
  if (u < 0.08) return u / 0.08;
  if (u < 0.34) {
    const t = (u - 0.08) / 0.26;
    return 1 - 0.84 * t;
  }
  if (u < 0.46) return 0.16;
  if (u < 0.56) {
    const t = (u - 0.46) / 0.1;
    return 0.16 + 0.72 * t;
  }
  const t = (u - 0.56) / 0.44;
  return 0.88 * (1 - t) * (1 - t);
}

function wrapInRange(val: number, min: number, max: number): number {
  const span = max - min;
  if (span <= 0) return min;
  if (val < min) return max - ((min - val) % span);
  if (val > max) return min + ((val - min) % span);
  return val;
}

export class WeatherController {
  private readonly config: WeatherZoneConfig;
  private readonly minX: number;
  private readonly maxX: number;
  private readonly minZ: number;
  private readonly maxZ: number;
  private readonly maxY: number;

  private readonly root = new THREE.Group();
  private readonly rainInstanced: THREE.InstancedMesh;
  private readonly snowInstanced: THREE.InstancedMesh;
  private readonly dustInstanced: THREE.InstancedMesh;

  private readonly rainMat: THREE.MeshBasicMaterial;
  private readonly snowMat: THREE.MeshBasicMaterial;
  private readonly dustMat: THREE.MeshBasicMaterial;
  private readonly mistMat: THREE.MeshBasicMaterial;
  private readonly mistMesh: THREE.Mesh;

  private readonly rainParticles: RainParticle[] = [];
  private readonly snowParticles: SnowParticle[] = [];
  private readonly dustParticles: DustParticle[] = [];
  private readonly dummy = new THREE.Object3D();

  private readonly baseHemiSky: THREE.Color | null = null;
  private readonly baseHemiGround: THREE.Color | null = null;
  private readonly baseHemiIntensity: number = 0.7;
  private readonly baseSunColor: THREE.Color | null = null;
  private readonly baseSunIntensity: number = 1.0;

  private readonly activeHemiSky = new THREE.Color();
  private readonly activeHemiGround = new THREE.Color();
  private activeHemiIntensity = 0.7;
  private readonly activeSunColor = new THREE.Color();
  private activeSunIntensity = 1.0;

  private readonly streetLightRecords: StreetLightRecord[] = [];
  private readonly puddleMeshes: THREE.Mesh[] = [];
  private readonly puddleMatRecords: PuddleMaterialRecord[] = [];

  private mode: WeatherVisualMode = 'clear_pre';
  private hasInitializedMode = false;
  private elapsed = 0;
  private disposed = false;

  // Blackout periodic lightning flash state
  private lightningCountdown = LIGHTNING_MIN_INTERVAL + Math.random() * (LIGHTNING_MAX_INTERVAL - LIGHTNING_MIN_INTERVAL);
  private flashActive = false;
  private flashElapsed = 0;

  constructor(config: WeatherZoneConfig) {
    this.config = config;
    this.minX = Math.min(config.minX, config.maxX);
    this.maxX = Math.max(config.minX, config.maxX);
    this.minZ = Math.min(config.minZ, config.maxZ);
    this.maxZ = Math.max(config.minZ, config.maxZ);
    this.maxY = Math.max(1.5, config.maxY);

    if (config.ambientHemi) {
      this.baseHemiSky = config.ambientHemi.color.clone();
      this.baseHemiGround = config.ambientHemi.groundColor.clone();
      this.baseHemiIntensity = config.ambientHemi.intensity;
      this.activeHemiSky.copy(this.baseHemiSky);
      this.activeHemiGround.copy(this.baseHemiGround);
      this.activeHemiIntensity = this.baseHemiIntensity;
    }

    if (config.sunDir) {
      this.baseSunColor = config.sunDir.color.clone();
      this.baseSunIntensity = config.sunDir.intensity;
      this.activeSunColor.copy(this.baseSunColor);
      this.activeSunIntensity = this.baseSunIntensity;
    }

    if (config.streetLights && config.streetLights.length > 0) {
      for (const light of config.streetLights) {
        if (!light) continue;
        this.streetLightRecords.push({
          light,
          baseColor: light.color.clone(),
          baseIntensity: light.intensity,
        });
      }
    }

    if (config.puddleMeshes && config.puddleMeshes.length > 0) {
      const seenMats = new Set<THREE.Material>();
      for (const mesh of config.puddleMeshes) {
        if (!mesh) continue;
        this.puddleMeshes.push(mesh);
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of mats) {
          if (!m || seenMats.has(m)) continue;
          seenMats.add(m);
          const rec: PuddleMaterialRecord = { mat: m };
          const anyMat = m as unknown as Record<string, unknown>;
          if (anyMat.color instanceof THREE.Color) rec.baseColor = anyMat.color.clone();
          if (typeof anyMat.roughness === 'number') rec.baseRoughness = anyMat.roughness;
          if (typeof anyMat.metalness === 'number') rec.baseMetalness = anyMat.metalness;
          if (typeof anyMat.opacity === 'number') rec.baseOpacity = anyMat.opacity;
          if (anyMat.emissive instanceof THREE.Color) rec.baseEmissive = anyMat.emissive.clone();
          if (typeof anyMat.emissiveIntensity === 'number') rec.baseEmissiveIntensity = anyMat.emissiveIntensity;
          this.puddleMatRecords.push(rec);
        }
      }
    }

    // Shared materials for the 3 GPU-instanced particle layers + ground mist
    this.rainMat = new THREE.MeshBasicMaterial({
      color: 0xa8dcff,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
    });
    this.snowMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0xeaf8ff).multiplyScalar(1.1),
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
    });
    this.dustMat = new THREE.MeshBasicMaterial({
      color: 0xebb570,
      transparent: true,
      opacity: 0.58,
      depthWrite: false,
    });
    this.mistMat = new THREE.MeshBasicMaterial({
      color: 0x62b2ff,
      transparent: true,
      opacity: 0.09,
      depthWrite: false,
    });

    const spanX = Math.max(0.5, this.maxX - this.minX);
    const spanZ = Math.max(0.5, this.maxZ - this.minZ);
    const centerX = (this.minX + this.maxX) * 0.5;
    const centerZ = (this.minZ + this.maxZ) * 0.5;

    this.mistMesh = new THREE.Mesh(new THREE.PlaneGeometry(spanX, spanZ), this.mistMat);
    this.mistMesh.rotation.x = -Math.PI / 2;
    this.mistMesh.position.set(centerX, 0.24, centerZ);
    this.mistMesh.castShadow = false;
    this.mistMesh.receiveShadow = false;
    this.mistMesh.renderOrder = 2;
    this.mistMesh.visible = false;

    const baseCount = Math.max(12, Math.floor(config.particleCount));
    const snowCount = Math.round(baseCount * 1.12);
    const dustCount = Math.round(baseCount * 0.85);

    this.rainInstanced = this.buildRainPool(baseCount);
    this.snowInstanced = this.buildSnowPool(snowCount);
    this.dustInstanced = this.buildDustPool(dustCount);

    this.syncRainMatrices(-0.14);
    this.syncSnowMatrices();
    this.syncDustMatrices();

    this.rainInstanced.visible = false;
    this.snowInstanced.visible = false;
    this.dustInstanced.visible = false;

    this.root.name = 'weather-controller-root';
    this.root.add(this.mistMesh, this.rainInstanced, this.snowInstanced, this.dustInstanced);
    config.parent.add(this.root);
  }

  private createInstancedLayer(
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    count: number
  ): THREE.InstancedMesh {
    const inst = new THREE.InstancedMesh(geo, mat, count);
    inst.castShadow = false;
    inst.receiveShadow = false;
    inst.frustumCulled = false;
    inst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    return inst;
  }

  private buildRainPool(count: number): THREE.InstancedMesh {
    const rainGeo = new THREE.CylinderGeometry(0.012, 0.012, 0.56, 4);
    const inst = this.createInstancedLayer(rainGeo, this.rainMat, count);
    const spanX = this.maxX - this.minX;
    const spanZ = this.maxZ - this.minZ;

    for (let i = 0; i < count; i++) {
      const p: RainParticle = {
        x: this.minX + Math.random() * spanX,
        y: 0.15 + Math.random() * this.maxY,
        z: this.minZ + Math.random() * spanZ,
        scaleY: 0.82 + Math.random() * 0.42,
        speed: 6.8 + Math.random() * 3.6,
      };
      this.rainParticles.push(p);
    }
    return inst;
  }

  private buildSnowPool(count: number): THREE.InstancedMesh {
    const snowGeo = new THREE.OctahedronGeometry(0.055, 0);
    const inst = this.createInstancedLayer(snowGeo, this.snowMat, count);
    const spanX = this.maxX - this.minX;
    const spanZ = this.maxZ - this.minZ;

    for (let i = 0; i < count; i++) {
      const p: SnowParticle = {
        x: this.minX + Math.random() * spanX,
        y: 0.1 + Math.random() * this.maxY,
        z: this.minZ + Math.random() * spanZ,
        rotX: Math.random() * Math.PI,
        rotY: Math.random() * Math.PI,
        rotZ: Math.random() * Math.PI,
        scale: 0.65 + Math.random() * 0.85,
        fallSpeed: 1.05 + Math.random() * 1.15,
        driftX: 0.48 + Math.random() * 0.46,
        swayAmpX: 0.35 + Math.random() * 0.45,
        swayAmpZ: 0.22 + Math.random() * 0.34,
        swayFreq: 1.1 + Math.random() * 1.3,
        phase: Math.random() * Math.PI * 2,
        rotSpeedX: (Math.random() - 0.5) * 2.8,
        rotSpeedY: (Math.random() - 0.5) * 2.8,
      };
      this.snowParticles.push(p);
    }
    return inst;
  }

  private buildDustPool(count: number): THREE.InstancedMesh {
    const dustGeo = new THREE.OctahedronGeometry(0.048, 0);
    const inst = this.createInstancedLayer(dustGeo, this.dustMat, count);
    const spanX = this.maxX - this.minX;
    const spanZ = this.maxZ - this.minZ;
    const dustCeiling = Math.max(1.2, this.maxY * 0.84);

    for (let i = 0; i < count; i++) {
      const baseY = 0.22 + Math.random() * (dustCeiling - 0.22);
      const p: DustParticle = {
        x: this.minX + Math.random() * spanX,
        y: baseY,
        z: this.minZ + Math.random() * spanZ,
        rotX: Math.random() * Math.PI,
        rotY: Math.random() * Math.PI,
        rotZ: Math.random() * Math.PI,
        sx: 1.3 + Math.random() * 1.25,
        sy: 0.55 + Math.random() * 0.4,
        sz: 0.65 + Math.random() * 0.45,
        driftX: 1.55 + Math.random() * 1.95,
        driftZ: (Math.random() - 0.5) * 0.42,
        bobAmp: 0.08 + Math.random() * 0.16,
        bobFreq: 1.2 + Math.random() * 1.5,
        phase: Math.random() * Math.PI * 2,
        baseY,
        rotSpeed: (Math.random() - 0.5) * 2.2,
      };
      this.dustParticles.push(p);
    }
    return inst;
  }

  private syncRainMatrices(slantZ: number): void {
    const isOccluded = this.config.isOccluded;
    const d = this.dummy;
    d.rotation.set(0, 0, slantZ);
    for (let i = 0; i < this.rainParticles.length; i++) {
      const p = this.rainParticles[i];
      d.position.set(p.x, p.y, p.z);
      if (isOccluded && isOccluded(p.x, p.z)) {
        d.scale.set(0, 0, 0);
      } else {
        d.scale.set(1, p.scaleY, 1);
      }
      d.updateMatrix();
      this.rainInstanced.setMatrixAt(i, d.matrix);
    }
    this.rainInstanced.instanceMatrix.needsUpdate = true;
  }

  private syncSnowMatrices(): void {
    const isOccluded = this.config.isOccluded;
    const d = this.dummy;
    for (let i = 0; i < this.snowParticles.length; i++) {
      const p = this.snowParticles[i];
      if (isOccluded && isOccluded(p.x, p.z)) {
        d.position.set(p.x, p.y, p.z);
        d.rotation.set(0, 0, 0);
        d.scale.set(0, 0, 0);
      } else {
        d.position.set(p.x, p.y, p.z);
        d.rotation.set(p.rotX, p.rotY, p.rotZ);
        d.scale.setScalar(p.scale);
      }
      d.updateMatrix();
      this.snowInstanced.setMatrixAt(i, d.matrix);
    }
    this.snowInstanced.instanceMatrix.needsUpdate = true;
  }

  private syncDustMatrices(): void {
    const isOccluded = this.config.isOccluded;
    const d = this.dummy;
    for (let i = 0; i < this.dustParticles.length; i++) {
      const p = this.dustParticles[i];
      if (isOccluded && isOccluded(p.x, p.z)) {
        d.position.set(p.x, p.y, p.z);
        d.rotation.set(0, 0, 0);
        d.scale.set(0, 0, 0);
      } else {
        d.position.set(p.x, p.y, p.z);
        d.rotation.set(p.rotX, p.rotY, p.rotZ);
        d.scale.set(p.sx, p.sy, p.sz);
      }
      d.updateMatrix();
      this.dustInstanced.setMatrixAt(i, d.matrix);
    }
    this.dustInstanced.instanceMatrix.needsUpdate = true;
  }

  private nextLightningDelay(): number {
    return LIGHTNING_MIN_INTERVAL + Math.random() * (LIGHTNING_MAX_INTERVAL - LIGHTNING_MIN_INTERVAL);
  }

  private applyActiveBaseLights(): void {
    if (this.config.ambientHemi) {
      this.config.ambientHemi.color.copy(this.activeHemiSky);
      this.config.ambientHemi.groundColor.copy(this.activeHemiGround);
      this.config.ambientHemi.intensity = this.activeHemiIntensity;
    }
    if (this.config.sunDir) {
      this.config.sunDir.color.copy(this.activeSunColor);
      this.config.sunDir.intensity = this.activeSunIntensity;
    }
  }

  public getMode(): WeatherVisualMode {
    return this.mode;
  }

  public setMode(mode: WeatherVisualMode): void {
    const modeChanged = !this.hasInitializedMode || mode !== this.mode;
    this.mode = mode;
    this.hasInitializedMode = true;

    const palette = WEATHER_PALETTES[mode];

    // 1. Scene background & FogExp2
    if (this.config.scene.background instanceof THREE.Color) {
      this.config.scene.background.setHex(palette.skyHex);
    } else {
      this.config.scene.background = new THREE.Color(palette.skyHex);
    }

    if (this.config.scene.fog instanceof THREE.FogExp2) {
      this.config.scene.fog.color.setHex(palette.fogHex);
      this.config.scene.fog.density = palette.fogDensity;
    } else {
      this.config.scene.fog = new THREE.FogExp2(palette.fogHex, palette.fogDensity);
    }

    // 2. Ambient HemisphereLight & Directional SunLight targets
    if (this.config.ambientHemi && this.baseHemiSky && this.baseHemiGround) {
      if (palette.hemiSkyHex === null) {
        this.activeHemiSky.copy(this.baseHemiSky);
      } else {
        this.activeHemiSky.setHex(palette.hemiSkyHex);
      }
      if (palette.hemiGroundHex === null) {
        this.activeHemiGround.copy(this.baseHemiGround);
      } else {
        this.activeHemiGround.setHex(palette.hemiGroundHex);
      }
      this.activeHemiIntensity = this.baseHemiIntensity * palette.hemiIntensityMult;
    }

    if (this.config.sunDir && this.baseSunColor) {
      if (palette.sunHex === null) {
        this.activeSunColor.copy(this.baseSunColor);
      } else {
        this.activeSunColor.setHex(palette.sunHex);
      }
      this.activeSunIntensity = this.baseSunIntensity * palette.sunIntensityMult;
    }

    if (mode !== 'blackout') {
      this.flashActive = false;
      this.flashElapsed = 0;
    } else if (modeChanged) {
      this.flashActive = false;
      this.flashElapsed = 0;
      this.lightningCountdown = this.nextLightningDelay();
    }

    if (!this.flashActive) {
      this.applyActiveBaseLights();
    }

    // 3. Streetlights (blackout sets intensity = 0 while keeping visible = true to prevent shader recompile!)
    for (const rec of this.streetLightRecords) {
      rec.light.color.setHex(palette.streetLightHex);
      rec.light.intensity =
        palette.streetLightIntensityMult === 0 ? 0 : rec.baseIntensity * palette.streetLightIntensityMult;
    }

    // 4. Puddle meshes & materials
    for (const mesh of this.puddleMeshes) {
      mesh.visible = palette.puddlesVisible;
    }
    if (palette.puddlesVisible) {
      for (const rec of this.puddleMatRecords) {
        const anyMat = rec.mat as unknown as Record<string, unknown>;
        if (anyMat.color instanceof THREE.Color) {
          anyMat.color.setHex(palette.puddleHex);
        }
        if (typeof anyMat.roughness === 'number') {
          anyMat.roughness = palette.puddleRoughness;
        }
        if (typeof anyMat.metalness === 'number') {
          anyMat.metalness = palette.puddleMetalness;
        }
        if (typeof anyMat.opacity === 'number') {
          anyMat.opacity = palette.puddleOpacity;
        }
        if (anyMat.emissive instanceof THREE.Color) {
          anyMat.emissive.setHex(palette.puddleEmissiveHex);
        }
        if (typeof anyMat.emissiveIntensity === 'number') {
          anyMat.emissiveIntensity = palette.puddleEmissiveIntensity;
        }
      }
    } else if (mode === 'clear_pre') {
      for (const rec of this.puddleMatRecords) {
        const anyMat = rec.mat as unknown as Record<string, unknown>;
        if (rec.baseColor && anyMat.color instanceof THREE.Color) {
          anyMat.color.copy(rec.baseColor);
        }
        if (rec.baseRoughness !== undefined && typeof anyMat.roughness === 'number') {
          anyMat.roughness = rec.baseRoughness;
        }
        if (rec.baseMetalness !== undefined && typeof anyMat.metalness === 'number') {
          anyMat.metalness = rec.baseMetalness;
        }
        if (rec.baseOpacity !== undefined && typeof anyMat.opacity === 'number') {
          anyMat.opacity = rec.baseOpacity;
        }
        if (rec.baseEmissive && anyMat.emissive instanceof THREE.Color) {
          anyMat.emissive.copy(rec.baseEmissive);
        }
        if (rec.baseEmissiveIntensity !== undefined && typeof anyMat.emissiveIntensity === 'number') {
          anyMat.emissiveIntensity = rec.baseEmissiveIntensity;
        }
      }
    }

    // 5. Ground-hugging mist plane
    this.mistMesh.visible = palette.mistVisible;
    this.mistMat.color.setHex(palette.mistHex);
    this.mistMat.opacity = palette.mistOpacity;

    // 6. GPU-instanced particle layers (≤ 1 draw call active at any time!)
    this.rainInstanced.visible = palette.particles === 'rain';
    this.snowInstanced.visible = palette.particles === 'snow';
    this.dustInstanced.visible = palette.particles === 'dust';

    if (palette.particles === 'rain') {
      this.rainMat.color.setHex(palette.rainHex).multiplyScalar(palette.rainHdrScale);
      this.rainMat.opacity = palette.rainOpacity;
      if (modeChanged) this.syncRainMatrices(palette.rainSlantZ);
    } else if (modeChanged && palette.particles === 'snow') {
      this.syncSnowMatrices();
    } else if (modeChanged && palette.particles === 'dust') {
      this.syncDustMatrices();
    }
  }

  public update(dt: number, activeVisible = true): void {
    const step = Math.min(Math.max(dt, 0), 0.1);
    if (step <= 0) return;

    this.elapsed += step;

    if (!activeVisible) {
      if (this.flashActive) {
        this.flashActive = false;
        this.flashElapsed = 0;
        this.applyActiveBaseLights();
      }
      return;
    }

    const palette = WEATHER_PALETTES[this.mode];
    const spanX = this.maxX - this.minX;
    const spanZ = this.maxZ - this.minZ;

    // 1. Mist gentle breathing pulse
    if (this.mistMesh.visible && palette.mistPulseAmp > 0) {
      const freq = this.mode === 'acid_rain' ? 2.1 : 1.25;
      this.mistMat.opacity = Math.max(0.02, palette.mistOpacity + Math.sin(this.elapsed * freq) * palette.mistPulseAmp);
    }

    // 2. Active instanced particle kinematics + occlusion masking
    if (this.rainInstanced.visible) {
      const speedMult = palette.rainSpeedMult;
      const slantSlope = Math.tan(palette.rainSlantZ);

      for (let i = 0; i < this.rainParticles.length; i++) {
        const p = this.rainParticles[i];
        const dy = p.speed * speedMult * step;
        p.y -= dy;
        p.x += slantSlope * dy;

        if (p.y < 0.08) {
          p.y = this.maxY + Math.random() * 0.45;
          p.x = this.minX + Math.random() * spanX;
          p.z = this.minZ + Math.random() * spanZ;
        } else {
          p.x = wrapInRange(p.x, this.minX, this.maxX);
        }
      }
      this.syncRainMatrices(palette.rainSlantZ);
    } else if (this.snowInstanced.visible) {
      for (let i = 0; i < this.snowParticles.length; i++) {
        const p = this.snowParticles[i];
        const wave = this.elapsed * p.swayFreq + p.phase;
        p.y -= p.fallSpeed * step;
        p.x += (p.driftX + Math.sin(wave) * p.swayAmpX) * step;
        p.z += Math.cos(wave * 0.85) * p.swayAmpZ * step;
        p.rotX += p.rotSpeedX * step;
        p.rotY += p.rotSpeedY * step;

        if (p.y < 0.06) {
          p.y = this.maxY + Math.random() * 0.5;
          p.x = this.minX + Math.random() * spanX;
          p.z = this.minZ + Math.random() * spanZ;
        } else {
          p.x = wrapInRange(p.x, this.minX, this.maxX);
          p.z = wrapInRange(p.z, this.minZ, this.maxZ);
        }
      }
      this.syncSnowMatrices();
    } else if (this.dustInstanced.visible) {
      for (let i = 0; i < this.dustParticles.length; i++) {
        const p = this.dustParticles[i];
        p.x += p.driftX * step;
        p.z += p.driftZ * step;
        p.y = Math.max(0.16, Math.min(this.maxY, p.baseY + Math.sin(this.elapsed * p.bobFreq + p.phase) * p.bobAmp));
        p.rotY += p.rotSpeed * step;
        p.rotZ += p.rotSpeed * 0.6 * step;

        p.x = wrapInRange(p.x, this.minX, this.maxX);
        p.z = wrapInRange(p.z, this.minZ, this.maxZ);
      }
      this.syncDustMatrices();
    }

    // 3. Blackout streetlamp blackout guard & periodic double-flicker lightning
    if (this.mode === 'blackout') {
      for (let i = 0; i < this.streetLightRecords.length; i++) {
        const rec = this.streetLightRecords[i];
        if (rec.light.intensity !== 0) {
          rec.light.intensity = 0;
        }
      }

      if (this.flashActive) {
        this.flashElapsed += step;
        const u = this.flashElapsed / LIGHTNING_FLASH_DURATION;
        if (u >= 1) {
          this.flashActive = false;
          this.flashElapsed = 0;
          this.applyActiveBaseLights();
        } else {
          const strength = evaluateLightningEnvelope(u);
          if (this.config.sunDir) {
            this.config.sunDir.color.copy(this.activeSunColor).lerp(LIGHTNING_COLOR, strength);
            this.config.sunDir.intensity =
              this.activeSunIntensity + strength * Math.max(2.6, this.baseSunIntensity * 2.4);
          }
          if (this.config.ambientHemi) {
            this.config.ambientHemi.color.copy(this.activeHemiSky).lerp(LIGHTNING_COLOR, strength);
            this.config.ambientHemi.groundColor
              .copy(this.activeHemiGround)
              .lerp(LIGHTNING_GROUND_COLOR, strength * 0.65);
            this.config.ambientHemi.intensity =
              this.activeHemiIntensity + strength * Math.max(1.4, this.baseHemiIntensity * 1.9);
          }
        }
      } else {
        this.lightningCountdown -= step;
        if (this.lightningCountdown <= 0) {
          this.lightningCountdown = this.nextLightningDelay();
          this.flashActive = true;
          this.flashElapsed = 0;
          this.config.onLightningFlash?.();
        }
      }
    }
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.root.parent?.remove(this.root);
    this.root.clear();
    this.rainInstanced.geometry.dispose();
    this.snowInstanced.geometry.dispose();
    this.dustInstanced.geometry.dispose();
    this.mistMesh.geometry.dispose();
    this.rainInstanced.dispose();
    this.snowInstanced.dispose();
    this.dustInstanced.dispose();
    this.rainMat.dispose();
    this.snowMat.dispose();
    this.dustMat.dispose();
    this.mistMat.dispose();
    this.streetLightRecords.length = 0;
    this.puddleMeshes.length = 0;
    this.puddleMatRecords.length = 0;
    this.rainParticles.length = 0;
    this.snowParticles.length = 0;
    this.dustParticles.length = 0;
  }
}
