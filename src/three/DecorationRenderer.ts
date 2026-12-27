import * as THREE from 'three';
import {
  DECORATION_MAP,
  DECOR_SLOTS,
  type DecorSlotDef,
  type DecorationId,
} from '../data/decorations';
import type { WeatherVisualMode } from '../data/disasters';
import type { SafeHouseFloor, SafeHouseZone } from '../data/rooms';
import { gameStore } from '../state/gameStore';
import { createDecorationModel } from './decorationModels';
import { disposeSceneChildren, markShared } from './dispose';

export interface DecorHitTarget {
  kind: 'slot' | 'decor';
  slotId: string;
  decorId?: DecorationId;
}

export interface DecorWorldLabel {
  id: string;
  position: THREE.Vector3;
  text: string;
  className?: string;
  clickable?: boolean;
}

interface SlotRecord {
  slot: DecorSlotDef;
  anchorGroup: THREE.Group;
  markerGroup: THREE.Group;
  ringMesh: THREE.Mesh;
  ringMat: THREE.MeshStandardMaterial;
  fillMesh: THREE.Mesh;
  fillMat: THREE.MeshBasicMaterial;
  hitDisc: THREE.Mesh;
  modelHolder: THREE.Group;
  builtDecorId: DecorationId | null;
  builtIsActive: boolean;
  bounceTime: number;
  phaseOffset: number;
  // Cached animated sub-node references inside placed model
  flameGroup: THREE.Object3D | null;
  fireLight: THREE.PointLight | null;
  vinylDisc: THREE.Object3D | null;
  arcadeScreen: THREE.Mesh | null;
  luckyPaw: THREE.Object3D | null;
  catPompom: THREE.Object3D | null;
  fairyGroup: THREE.Object3D | null;
  neonGroup: THREE.Object3D | null;
  swingSeat: THREE.Object3D | null;
  teaSteam: THREE.Object3D | null;
  lanternCore: THREE.Mesh | null;
  chimeBells: THREE.Object3D | null;
  swingBoost: number;
}

const BOUNCE_DURATION = 0.42;

export class DecorationRenderer {
  public readonly yardGroup = new THREE.Group();
  public readonly groundGroup = new THREE.Group();
  public readonly basementGroup = new THREE.Group();
  public readonly interactiveMeshes: THREE.Object3D[] = [];
  public readonly targetMap = new Map<THREE.Object3D, DecorHitTarget>();
  public interactiveVersion = 0;

  private slots = new Map<string, SlotRecord>();
  private ownedMarkerResources: Array<THREE.BufferGeometry | THREE.Material> = [];
  private decorMode = false;
  private selectedSlotId: string | null = null;
  private lastActiveFloor: SafeHouseFloor = 'ground';
  private lastActiveZone: SafeHouseZone = 'yard';
  private animClock = 0;

  constructor() {
    this.yardGroup.name = 'decor_yard_group';
    this.groundGroup.name = 'decor_ground_group';
    this.basementGroup.name = 'decor_basement_group';

    const hitDiscMat = markShared(
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    this.ownedMarkerResources.push(hitDiscMat);

    const markerGeoCache = new Map<
      DecorSlotDef['category'],
      { ringGeo: THREE.RingGeometry; fillGeo: THREE.CircleGeometry; hitGeo: THREE.CircleGeometry }
    >();
    const getCategoryGeos = (slot: DecorSlotDef) => {
      const existing = markerGeoCache.get(slot.category);
      if (existing) return existing;
      const { outerR, innerR, hitR } = this.getMarkerDimensions(slot);
      const ringGeo = markShared(new THREE.RingGeometry(innerR, outerR, 36));
      const fillGeo = markShared(new THREE.CircleGeometry(innerR * 0.96, 32));
      const hitGeo = markShared(new THREE.CircleGeometry(hitR, 24));
      this.ownedMarkerResources.push(ringGeo, fillGeo, hitGeo);
      const bundle = { ringGeo, fillGeo, hitGeo };
      markerGeoCache.set(slot.category, bundle);
      return bundle;
    };

    DECOR_SLOTS.forEach((slot, idx) => {
      const anchorGroup = new THREE.Group();
      anchorGroup.name = `decor_slot_${slot.id}`;
      anchorGroup.position.set(slot.x, slot.y, slot.z);
      anchorGroup.rotation.y = slot.defaultRotY;

      const markerGroup = new THREE.Group();
      const { ringGeo, fillGeo, hitGeo } = getCategoryGeos(slot);

      const ringMat = new THREE.MeshStandardMaterial({
        color: 0x67cba5,
        emissive: 0x42a580,
        emissiveIntensity: 0.45,
        transparent: true,
        opacity: 0.88,
        roughness: 0.45,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const ringMesh = new THREE.Mesh(ringGeo, ringMat);
      ringMesh.castShadow = false;
      ringMesh.receiveShadow = false;

      const fillMat = new THREE.MeshBasicMaterial({
        color: 0x8fe0c2,
        transparent: true,
        opacity: 0.16,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const fillMesh = new THREE.Mesh(fillGeo, fillMat);
      fillMesh.castShadow = false;
      fillMesh.receiveShadow = false;

      // Generous invisible click disc for effortless slot selection in Decor Mode
      const hitDisc = new THREE.Mesh(hitGeo, hitDiscMat);
      hitDisc.castShadow = false;
      hitDisc.receiveShadow = false;

      markerGroup.add(fillMesh, ringMesh, hitDisc);

      if (slot.category === 'wall') {
        // Wall markers lie vertically flush against +Z wall face
        markerGroup.position.set(0, 0, 0.11);
      } else {
        // Floor markers hover cleanly above floor / rugs / yard stone without z-fighting
        markerGroup.rotation.x = -Math.PI / 2;
        markerGroup.position.set(0, slot.category === 'rug' || slot.outdoor ? 0.055 : 0.042, 0);
      }
      markerGroup.visible = false;

      const modelHolder = new THREE.Group();
      anchorGroup.add(modelHolder, markerGroup);

      if (slot.outdoor) {
        this.yardGroup.add(anchorGroup);
      } else if (slot.floor === 'ground') {
        this.groundGroup.add(anchorGroup);
      } else {
        this.basementGroup.add(anchorGroup);
      }

      this.slots.set(slot.id, {
        slot,
        anchorGroup,
        markerGroup,
        ringMesh,
        ringMat,
        fillMesh,
        fillMat,
        hitDisc,
        modelHolder,
        builtDecorId: null,
        builtIsActive: false,
        bounceTime: 0,
        phaseOffset: idx * 0.65,
        flameGroup: null,
        fireLight: null,
        vinylDisc: null,
        arcadeScreen: null,
        luckyPaw: null,
        catPompom: null,
        fairyGroup: null,
        neonGroup: null,
        swingSeat: null,
        teaSteam: null,
        lanternCore: null,
        chimeBells: null,
        swingBoost: 0,
      });
    });

    const initState = gameStore.getState();
    this.syncWithStore(initState.safeHouseFloor, initState.safeHouseZone);
  }

  private getMarkerDimensions(slot: DecorSlotDef): { outerR: number; innerR: number; hitR: number } {
    switch (slot.category) {
      case 'rug':
        return { outerR: 0.96, innerR: 0.82, hitR: 1.15 };
      case 'wall':
        return { outerR: 0.56, innerR: 0.44, hitR: 0.78 };
      case 'furniture':
        return { outerR: 0.66, innerR: 0.54, hitR: 0.85 };
      case 'accent':
        return { outerR: 0.44, innerR: 0.34, hitR: 0.6 };
    }
  }

  private isSlotInActiveContext(slot: DecorSlotDef, floor: SafeHouseFloor, zone: SafeHouseZone): boolean {
    if (floor === 'basement') {
      return slot.floor === 'basement';
    }
    if (zone === 'rooftop') {
      return false;
    }
    return zone === 'yard' ? slot.floor === 'ground' && Boolean(slot.outdoor) : slot.floor === 'ground' && !slot.outdoor;
  }

  public isDecorMode(): boolean {
    return this.decorMode;
  }

  public setDecorMode(active: boolean): void {
    if (this.decorMode === active) return;
    this.decorMode = active;
    if (!active) {
      this.selectedSlotId = null;
    }
    this.refreshMarkersAndInteractivity(this.lastActiveFloor, this.lastActiveZone);
  }

  public setSelectedSlot(slotId: string | null): void {
    if (this.selectedSlotId === slotId) return;
    this.selectedSlotId = slotId;
    this.refreshMarkersAndInteractivity(this.lastActiveFloor, this.lastActiveZone);
  }

  public syncWithStore(activeFloor: SafeHouseFloor, activeZone?: SafeHouseZone): void {
    const resolvedZone = activeZone ?? this.lastActiveZone;
    this.lastActiveFloor = activeFloor;
    this.lastActiveZone = resolvedZone;
    const state = gameStore.getState();

    for (const rec of this.slots.values()) {
      const slotId = rec.slot.id;
      const decorId = state.placedDecorations[slotId] ?? null;
      const rotSteps = rec.slot.category === 'wall' ? 0 : (state.decorRotations[slotId] ?? 0);

      let isActive = true;
      if (decorId === 'furn_fireplace') {
        isActive = state.decorActiveToggles[slotId] ?? true;
      } else if (decorId === 'furn_vinyl_player') {
        isActive = state.decorActiveToggles[slotId] ?? false;
      } else if (decorId) {
        isActive = state.decorActiveToggles[slotId] ?? true;
      }

      if (decorId !== rec.builtDecorId || isActive !== rec.builtIsActive) {
        this.rebuildSlotModel(rec, decorId, isActive);
      }

      rec.modelHolder.rotation.y = (rotSteps * Math.PI) / 2;

      // Modulate PointLight intensity instead of toggling .visible so WebGL never recompiles shaders!
      const isInContext = this.isSlotInActiveContext(rec.slot, activeFloor, resolvedZone);
      if (rec.fireLight) {
        rec.fireLight.visible = true;
        rec.fireLight.intensity = isInContext && rec.builtIsActive ? 2.15 : 0;
      }
      rec.modelHolder.traverse((obj) => {
        if (obj instanceof THREE.PointLight) {
          obj.visible = true;
          obj.intensity = isInContext && rec.builtIsActive ? (obj.userData.baseIntensity ?? obj.intensity) : 0;
        }
      });
    }

    this.refreshMarkersAndInteractivity(activeFloor, resolvedZone);
  }

  public hasLitFireplaceOnFloor(floor: SafeHouseFloor): boolean {
    for (const rec of this.slots.values()) {
      if (rec.slot.floor === floor && !rec.slot.outdoor && rec.builtDecorId === 'furn_fireplace' && rec.builtIsActive) {
        return true;
      }
    }
    return false;
  }

  private rebuildSlotModel(rec: SlotRecord, decorId: DecorationId | null, isActive: boolean): void {
    // Dispose & clear previous model cleanly (zero GPU geometry/material leaks!)
    disposeSceneChildren(rec.modelHolder);
    rec.flameGroup = null;
    rec.fireLight = null;
    rec.vinylDisc = null;
    rec.arcadeScreen = null;
    rec.luckyPaw = null;
    rec.catPompom = null;
    rec.fairyGroup = null;
    rec.neonGroup = null;
    rec.swingSeat = null;
    rec.teaSteam = null;
    rec.lanternCore = null;
    rec.chimeBells = null;
    rec.swingBoost = 0;
    rec.builtDecorId = decorId;
    rec.builtIsActive = isActive;

    if (!decorId) return;

    const model = createDecorationModel(decorId, isActive);
    rec.modelHolder.add(model);

    // Cache named animated sub-meshes for zero-allocation update() loops
    rec.flameGroup = model.getObjectByName('decor_flame') ?? null;
    const foundLight = model.getObjectByName('decor_fire_light');
    rec.fireLight = foundLight instanceof THREE.PointLight ? foundLight : null;
    rec.vinylDisc = model.getObjectByName('decor_vinyl_disc') ?? null;
    const foundScreen = model.getObjectByName('decor_arcade_screen');
    rec.arcadeScreen = foundScreen instanceof THREE.Mesh ? foundScreen : null;
    rec.luckyPaw = model.getObjectByName('decor_lucky_paw') ?? null;
    rec.catPompom = model.getObjectByName('decor_cat_pompom') ?? null;
    rec.fairyGroup = model.getObjectByName('decor_fairy_lights') ?? null;
    rec.neonGroup = model.getObjectByName('decor_neon_glow') ?? null;
    rec.swingSeat = model.getObjectByName('decor_swing_seat') ?? null;
    rec.teaSteam = model.getObjectByName('decor_tea_steam') ?? null;
    const foundLanternCore = model.getObjectByName('decor_lantern_core');
    rec.lanternCore = foundLanternCore instanceof THREE.Mesh ? foundLanternCore : null;
    rec.chimeBells = model.getObjectByName('decor_chime_bells') ?? null;
  }

  private refreshMarkersAndInteractivity(activeFloor: SafeHouseFloor, activeZone: SafeHouseZone): void {
    this.interactiveMeshes.length = 0;
    this.targetMap.clear();
    this.interactiveVersion++;

    for (const rec of this.slots.values()) {
      const isInContext = this.isSlotInActiveContext(rec.slot, activeFloor, activeZone);

      if (this.decorMode && isInContext) {
        rec.markerGroup.visible = true;
        const isSelected = rec.slot.id === this.selectedSlotId;
        const hasDecor = rec.builtDecorId !== null;

        if (isSelected) {
          rec.ringMat.color.setHex(0xf6ca54);
          rec.ringMat.emissive.setHex(0xe5ad2e);
          rec.ringMat.emissiveIntensity = 0.72;
          rec.ringMat.opacity = 0.96;
          rec.fillMat.color.setHex(0xf6ca54);
          rec.fillMat.opacity = 0.24;
        } else if (hasDecor) {
          rec.ringMat.color.setHex(0xf2b979);
          rec.ringMat.emissive.setHex(0xd9924c);
          rec.ringMat.emissiveIntensity = 0.48;
          rec.ringMat.opacity = 0.84;
          rec.fillMat.color.setHex(0xf6c98e);
          rec.fillMat.opacity = 0.14;
        } else {
          rec.ringMat.color.setHex(0x67cba5);
          rec.ringMat.emissive.setHex(0x42a580);
          rec.ringMat.emissiveIntensity = 0.45;
          rec.ringMat.opacity = 0.86;
          rec.fillMat.color.setHex(0x8fe0c2);
          rec.fillMat.opacity = 0.16;
        }

        const slotTarget: DecorHitTarget = {
          kind: 'slot',
          slotId: rec.slot.id,
          decorId: rec.builtDecorId ?? undefined,
        };

        this.interactiveMeshes.push(rec.hitDisc, rec.ringMesh);
        this.targetMap.set(rec.hitDisc, slotTarget);
        this.targetMap.set(rec.ringMesh, slotTarget);

        // Allow clicking placed models directly in Decor Mode to select their slot
        if (rec.builtDecorId) {
          rec.modelHolder.traverse((obj) => {
            if (obj instanceof THREE.Mesh) {
              this.interactiveMeshes.push(obj);
              this.targetMap.set(obj, slotTarget);
            }
          });
        }
      } else {
        rec.markerGroup.visible = false;

        // Outside Decor Mode: interactive placed furniture remains clickable!
        if (!this.decorMode && isInContext && rec.builtDecorId) {
          const def = DECORATION_MAP[rec.builtDecorId];
          if (def?.interactive) {
            const decorTarget: DecorHitTarget = {
              kind: 'decor',
              slotId: rec.slot.id,
              decorId: rec.builtDecorId,
            };
            rec.modelHolder.traverse((obj) => {
              if (obj instanceof THREE.Mesh) {
                this.interactiveMeshes.push(obj);
                this.targetMap.set(obj, decorTarget);
              }
            });
          }
        }
      }
    }
  }

  public triggerBounce(slotId: string): void {
    const rec = this.slots.get(slotId);
    if (!rec) return;
    rec.bounceTime = 0.0001;
    rec.swingBoost = 1.0;
  }

  public getWorldLabels(activeFloor: SafeHouseFloor, activeZone?: SafeHouseZone): DecorWorldLabel[] {
    if (!this.decorMode) return [];

    const resolvedZone = activeZone ?? this.lastActiveZone;
    const labels: DecorWorldLabel[] = [];
    for (const rec of this.slots.values()) {
      if (!this.isSlotInActiveContext(rec.slot, activeFloor, resolvedZone)) continue;

      const isSelected = rec.slot.id === this.selectedSlotId;
      const hasDecor = rec.builtDecorId !== null;
      let offsetY = 0.42;
      if (rec.slot.category === 'wall') {
        offsetY = 0.68;
      } else if (rec.slot.category === 'rug') {
        offsetY = 0.34;
      } else if (rec.slot.category === 'furniture') {
        if (!hasDecor) {
          offsetY = 0.48;
        } else if (rec.builtDecorId === 'furn_tea_pavilion') {
          offsetY = 2.18;
        } else if (rec.builtDecorId === 'furn_yard_swing') {
          offsetY = 1.88;
        } else {
          offsetY = 1.56;
        }
      } else if (rec.slot.category === 'accent') {
        if (!hasDecor) {
          offsetY = 0.44;
        } else if (rec.builtDecorId === 'acc_wind_chime') {
          offsetY = 1.74;
        } else if (rec.builtDecorId === 'acc_stone_lantern') {
          offsetY = 1.22;
        } else {
          offsetY = 1.02;
        }
      }

      const iconPrefix = rec.slot.outdoor
        ? rec.slot.roomId === 'back_yard'
          ? '🎋'
          : '🌻'
        : '🛋️';
      const baseChip = isSelected ? 'chip-door is-selected' : hasDecor ? 'chip-full' : 'chip-ice';
      labels.push({
        id: `decor-slot-${rec.slot.id}`,
        position: new THREE.Vector3(rec.slot.x, rec.slot.y + offsetY, rec.slot.z),
        text: `${iconPrefix} ${rec.slot.name}`,
        className: `${baseChip} is-clickable is-decor-pin`,
        clickable: true,
      });
    }
    return labels;
  }

  public getCatTreeWorldPos(activeFloor: SafeHouseFloor, out?: THREE.Vector3): THREE.Vector3 | null {
    const placed = gameStore.getState().placedDecorations;
    for (const slot of DECOR_SLOTS) {
      if (slot.floor !== activeFloor || slot.outdoor) continue;
      if (placed[slot.id] === 'furn_cat_tree') {
        return out ? out.set(slot.x, slot.y, slot.z) : new THREE.Vector3(slot.x, slot.y, slot.z);
      }
    }
    return null;
  }

  public update(
    dt: number,
    activeFloor: SafeHouseFloor,
    activeZone?: SafeHouseZone,
    weatherMode?: WeatherVisualMode
  ): void {
    this.animClock += dt;
    const t = this.animClock;
    const resolvedZone = activeZone ?? this.lastActiveZone;
    const resolvedWeather: WeatherVisualMode = weatherMode ?? gameStore.getWeatherVisualMode();

    for (const rec of this.slots.values()) {
      // Animate outdoor models whenever ground estate is active (yard, rooftop, overview & looking out from interior);
      // animate indoor ground models ONLY when resolvedZone === 'interior' (strictly culled on yard & rooftop)!
      if (rec.slot.floor !== activeFloor) continue;
      if (activeFloor === 'ground' && !rec.slot.outdoor && resolvedZone !== 'interior') continue;

      // 1. Pulsing glowing rings in Decor Mode
      if (this.decorMode && rec.markerGroup.visible) {
        const isSelected = rec.slot.id === this.selectedSlotId;
        const pulse = isSelected
          ? 1.07 + Math.sin(t * 5.4) * 0.08
          : 0.99 + Math.sin(t * 3.1 + rec.phaseOffset) * 0.055;
        rec.ringMesh.scale.setScalar(pulse);
        rec.fillMesh.scale.setScalar(0.96 + (pulse - 1.0) * 0.6);
      }

      // 2. Squash-and-stretch placement / interaction bounce
      if (rec.bounceTime > 0) {
        rec.bounceTime += dt;
        if (rec.bounceTime >= BOUNCE_DURATION) {
          rec.bounceTime = 0;
          rec.modelHolder.scale.set(1, 1, 1);
        } else {
          const p = rec.bounceTime / BOUNCE_DURATION;
          const damp = Math.exp(-p * 4.6);
          const wave = Math.sin(p * Math.PI * 3.0);
          if (rec.slot.category === 'wall') {
            const s = 1 + wave * 0.16 * damp;
            rec.modelHolder.scale.set(s, s, 1 + Math.abs(wave) * 0.18 * damp);
          } else {
            const sy = 1 + wave * 0.24 * damp;
            const sxz = 1 - wave * 0.13 * damp;
            rec.modelHolder.scale.set(sxz, sy, sxz);
          }
        }
      }

      if (rec.swingBoost > 0) {
        rec.swingBoost = Math.max(0, rec.swingBoost - dt * 0.34);
      }

      // 3. Fireplace flickering flame & warm PointLight glow
      if (rec.flameGroup && rec.builtIsActive) {
        const flickerA = Math.sin(t * 13.5 + rec.phaseOffset) * 0.12;
        const flickerB = Math.sin(t * 21.7 + rec.phaseOffset * 2.1) * 0.08;
        const scaleY = 1.0 + flickerA + flickerB;
        const scaleXZ = 1.0 - flickerA * 0.45;
        rec.flameGroup.scale.set(scaleXZ, Math.max(0.75, scaleY), scaleXZ);
        rec.flameGroup.rotation.y = Math.sin(t * 7.2 + rec.phaseOffset) * 0.12;
        if (rec.fireLight) {
          rec.fireLight.intensity = 2.15 + flickerA * 2.4 + flickerB * 1.6;
        }
      }

      // 4. Vinyl player spinning record disc
      if (rec.vinylDisc && rec.builtIsActive) {
        rec.vinylDisc.rotation.y -= dt * 2.15;
      }

      // 5. Arcade CRT screen subtle emissive glow pulse
      if (rec.arcadeScreen) {
        const screenMat = rec.arcadeScreen.material;
        if (screenMat instanceof THREE.MeshStandardMaterial) {
          const base = rec.builtIsActive ? 1.55 : 0.85;
          screenMat.emissiveIntensity = base + Math.sin(t * 4.4 + rec.phaseOffset) * 0.24;
        }
      }

      // 6. Lucky cat beckoning paw wave
      if (rec.luckyPaw) {
        rec.luckyPaw.rotation.x = -0.32 + Math.sin(t * 4.8 + rec.phaseOffset) * 0.46;
      }

      // 7. Cat tree dangling pom-pom sway
      if (rec.catPompom) {
        rec.catPompom.rotation.z = Math.sin(t * 2.4 + rec.phaseOffset) * 0.16;
        rec.catPompom.rotation.x = Math.cos(t * 1.9 + rec.phaseOffset) * 0.08;
      }

      // 8. Fairy canopy subtle breath shimmer
      if (rec.fairyGroup) {
        const children = rec.fairyGroup.children;
        for (let i = 0; i < children.length; i++) {
          const bulb = children[i];
          const phase = (bulb.userData.phase as number | undefined) ?? i;
          const s = 0.88 + Math.sin(t * 3.2 + phase) * 0.18;
          bulb.scale.setScalar(s);
        }
      }

      // 9. Neon sign gentle breathing hum
      if (rec.neonGroup) {
        const hum = 1.0 + Math.sin(t * 5.2 + rec.phaseOffset) * 0.025;
        rec.neonGroup.scale.set(1, 1, hum);
      }

      // 10. Outdoor yard swing gentle breeze sway + interactive swing boost arc
      if (rec.swingSeat) {
        const breezeAmp =
          resolvedWeather === 'blizzard' || resolvedWeather === 'acid_rain'
            ? 0.11
            : resolvedWeather === 'rain_calm'
              ? 0.085
              : 0.055;
        const boostAmp = rec.swingBoost * rec.swingBoost * 0.36;
        const freq = 1.65 + rec.swingBoost * 1.15;
        rec.swingSeat.rotation.x = Math.sin(t * freq + rec.phaseOffset) * (breezeAmp + boostAmp);
        rec.swingSeat.rotation.z = Math.cos(t * 0.9 + rec.phaseOffset) * (0.014 + rec.swingBoost * 0.018);
      }

      // 11. Tea pavilion rising translucent steam wisps above celadon teapot
      if (rec.teaSteam) {
        const wisps = rec.teaSteam.children;
        for (let i = 0; i < wisps.length; i++) {
          const wisp = wisps[i];
          const cycle = (t * 0.42 + rec.phaseOffset * 0.3 + i / wisps.length) % 1;
          const envelope = Math.sin(cycle * Math.PI);
          wisp.position.y = cycle * 0.32;
          wisp.position.x = Math.sin(t * 1.8 + i * 2.1 + rec.phaseOffset) * 0.032 * (0.3 + cycle);
          wisp.position.z = Math.cos(t * 1.5 + i * 1.7 + rec.phaseOffset) * 0.026 * (0.3 + cycle);
          const s = 0.55 + envelope * 0.78 + cycle * 0.25;
          wisp.scale.setScalar(s);
          if (wisp instanceof THREE.Mesh) {
            const wMat = wisp.material;
            if (wMat instanceof THREE.MeshLambertMaterial || wMat instanceof THREE.MeshStandardMaterial) {
              wMat.opacity = envelope * 0.46;
            }
          }
        }
      }

      // 12. Yukimi stone lantern warm emissive glow (strong Bloom beacon in blackout/blood_moon, ZERO PointLights!)
      if (rec.lanternCore) {
        const coreMat = rec.lanternCore.material;
        if (coreMat instanceof THREE.MeshLambertMaterial || coreMat instanceof THREE.MeshStandardMaterial) {
          const isDarkEmergency = resolvedWeather === 'blackout' || resolvedWeather === 'blood_moon';
          const baseIntensity = isDarkEmergency ? 3.6 : 1.85;
          const pulse = Math.sin(t * 3.4 + rec.phaseOffset) * 0.16 + Math.sin(t * 6.8 + rec.phaseOffset * 1.7) * 0.08;
          coreMat.emissiveIntensity = baseIntensity + pulse * (isDarkEmergency ? 1.4 : 0.85);
        }
      }

      // 13. Wind chime furin bells swaying & fluttering in mountain breeze
      if (rec.chimeBells) {
        const windMult =
          resolvedWeather === 'blizzard' || resolvedWeather === 'acid_rain'
            ? 1.85
            : resolvedWeather === 'rain_calm'
              ? 1.35
              : 1.0;
        const boost = rec.swingBoost * 0.18;
        rec.chimeBells.rotation.z = Math.sin(t * 1.9 + rec.phaseOffset) * (0.045 * windMult + boost * 0.5);
        const bells = rec.chimeBells.children;
        for (let i = 0; i < bells.length; i++) {
          const bell = bells[i];
          const ph = rec.phaseOffset + i * 1.35;
          bell.rotation.z = Math.sin(t * (2.6 + i * 0.35) + ph) * (0.11 * windMult + boost);
          bell.rotation.x = Math.cos(t * (2.1 + i * 0.25) + ph * 1.2) * (0.08 * windMult + boost * 0.7);
          bell.rotation.y = Math.sin(t * 1.4 + ph) * (0.22 * windMult);
        }
      }
    }
  }

  public dispose(): void {
    for (const rec of this.slots.values()) {
      disposeSceneChildren(rec.modelHolder);
    }
    disposeSceneChildren(this.yardGroup);
    disposeSceneChildren(this.groundGroup);
    disposeSceneChildren(this.basementGroup);
    for (const res of this.ownedMarkerResources) {
      res.dispose();
    }
    this.ownedMarkerResources.length = 0;
    this.slots.clear();
    this.interactiveMeshes.length = 0;
    this.targetMap.clear();
    this.selectedSlotId = null;
    this.decorMode = false;
    this.interactiveVersion++;
  }
}
