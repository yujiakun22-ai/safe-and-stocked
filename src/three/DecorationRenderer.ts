import * as THREE from 'three';
import {
  DECORATION_MAP,
  DECOR_SLOTS,
  type DecorSlotDef,
  type DecorationId,
} from '../data/decorations';
import type { SafeHouseFloor } from '../data/rooms';
import { gameStore } from '../state/gameStore';
import { createDecorationModel } from './decorationModels';
import { disposeSceneChildren } from './dispose';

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
}

const BOUNCE_DURATION = 0.42;

export class DecorationRenderer {
  public readonly groundGroup = new THREE.Group();
  public readonly basementGroup = new THREE.Group();
  public readonly interactiveMeshes: THREE.Object3D[] = [];
  public readonly targetMap = new Map<THREE.Object3D, DecorHitTarget>();

  private slots = new Map<string, SlotRecord>();
  private decorMode = false;
  private selectedSlotId: string | null = null;
  private lastActiveFloor: SafeHouseFloor = 'ground';
  private animClock = 0;

  constructor() {
    this.groundGroup.name = 'decor_ground_group';
    this.basementGroup.name = 'decor_basement_group';

    DECOR_SLOTS.forEach((slot, idx) => {
      const anchorGroup = new THREE.Group();
      anchorGroup.name = `decor_slot_${slot.id}`;
      anchorGroup.position.set(slot.x, slot.y, slot.z);
      anchorGroup.rotation.y = slot.defaultRotY;

      const markerGroup = new THREE.Group();
      const { outerR, innerR, hitR } = this.getMarkerDimensions(slot);

      const ringMat = new THREE.MeshStandardMaterial({
        color: 0x9ef4ff,
        emissive: 0x5ce2ff,
        emissiveIntensity: 2.1,
        transparent: true,
        opacity: 0.9,
        roughness: 0.2,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const ringMesh = new THREE.Mesh(new THREE.RingGeometry(innerR, outerR, 36), ringMat);

      const fillMat = new THREE.MeshBasicMaterial({
        color: 0x6ee8ff,
        transparent: true,
        opacity: 0.14,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const fillMesh = new THREE.Mesh(new THREE.CircleGeometry(innerR * 0.96, 32), fillMat);

      // Generous invisible click disc for effortless slot selection in Decor Mode
      const hitDisc = new THREE.Mesh(
        new THREE.CircleGeometry(hitR, 24),
        new THREE.MeshBasicMaterial({
          color: 0xffffff,
          transparent: true,
          opacity: 0,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );

      markerGroup.add(fillMesh, ringMesh, hitDisc);

      if (slot.category === 'wall') {
        // Wall markers lie vertically flush against +Z wall face
        markerGroup.position.set(0, 0, 0.11);
      } else {
        // Floor markers hover cleanly above floor / rugs without z-fighting
        markerGroup.rotation.x = -Math.PI / 2;
        markerGroup.position.set(0, slot.category === 'rug' ? 0.055 : 0.042, 0);
      }
      markerGroup.visible = false;

      const modelHolder = new THREE.Group();
      anchorGroup.add(modelHolder, markerGroup);

      if (slot.floor === 'ground') {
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
      });
    });

    this.syncWithStore(gameStore.getState().safeHouseFloor);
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

  public isDecorMode(): boolean {
    return this.decorMode;
  }

  public setDecorMode(active: boolean): void {
    if (this.decorMode === active) return;
    this.decorMode = active;
    if (!active) {
      this.selectedSlotId = null;
    }
    this.refreshMarkersAndInteractivity(this.lastActiveFloor);
  }

  public setSelectedSlot(slotId: string | null): void {
    if (this.selectedSlotId === slotId) return;
    this.selectedSlotId = slotId;
    this.refreshMarkersAndInteractivity(this.lastActiveFloor);
  }

  public syncWithStore(activeFloor: SafeHouseFloor): void {
    this.lastActiveFloor = activeFloor;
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
      const isOnActiveFloor = rec.slot.floor === activeFloor;
      if (rec.fireLight) {
        rec.fireLight.visible = true;
        rec.fireLight.intensity = isOnActiveFloor && rec.builtIsActive ? 2.15 : 0;
      }
      rec.modelHolder.traverse((obj) => {
        if (obj instanceof THREE.PointLight) {
          obj.visible = true;
          obj.intensity = isOnActiveFloor && rec.builtIsActive ? (obj.userData.baseIntensity ?? obj.intensity) : 0;
        }
      });
    }

    this.refreshMarkersAndInteractivity(activeFloor);
  }

  public hasLitFireplaceOnFloor(floor: SafeHouseFloor): boolean {
    for (const rec of this.slots.values()) {
      if (rec.slot.floor === floor && rec.builtDecorId === 'furn_fireplace' && rec.builtIsActive) {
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
  }

  private refreshMarkersAndInteractivity(activeFloor: SafeHouseFloor): void {
    this.interactiveMeshes.length = 0;
    this.targetMap.clear();

    for (const rec of this.slots.values()) {
      const isOnActiveFloor = rec.slot.floor === activeFloor;

      if (this.decorMode && isOnActiveFloor) {
        rec.markerGroup.visible = true;
        const isSelected = rec.slot.id === this.selectedSlotId;
        const hasDecor = rec.builtDecorId !== null;

        if (isSelected) {
          rec.ringMat.color.setHex(0xfff1a6);
          rec.ringMat.emissive.setHex(0xffd24d);
          rec.ringMat.emissiveIntensity = 3.2;
          rec.ringMat.opacity = 0.98;
          rec.fillMat.color.setHex(0xffd65c);
          rec.fillMat.opacity = 0.26;
        } else if (hasDecor) {
          rec.ringMat.color.setHex(0xffe1a8);
          rec.ringMat.emissive.setHex(0xffb444);
          rec.ringMat.emissiveIntensity = 2.0;
          rec.ringMat.opacity = 0.85;
          rec.fillMat.color.setHex(0xffc363);
          rec.fillMat.opacity = 0.12;
        } else {
          rec.ringMat.color.setHex(0xb8f6ff);
          rec.ringMat.emissive.setHex(0x52e0ff);
          rec.ringMat.emissiveIntensity = 2.1;
          rec.ringMat.opacity = 0.85;
          rec.fillMat.color.setHex(0x66e8ff);
          rec.fillMat.opacity = 0.14;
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
        if (!this.decorMode && isOnActiveFloor && rec.builtDecorId) {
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
  }

  public getWorldLabels(activeFloor: SafeHouseFloor): DecorWorldLabel[] {
    if (!this.decorMode) return [];

    const labels: DecorWorldLabel[] = [];
    for (const rec of this.slots.values()) {
      if (rec.slot.floor !== activeFloor) continue;

      const isSelected = rec.slot.id === this.selectedSlotId;
      const hasDecor = rec.builtDecorId !== null;
      let offsetY = 0.42;
      if (rec.slot.category === 'wall') {
        offsetY = 0.68;
      } else if (rec.slot.category === 'rug') {
        offsetY = 0.34;
      } else if (rec.slot.category === 'furniture') {
        offsetY = hasDecor ? 1.56 : 0.48;
      } else if (rec.slot.category === 'accent') {
        offsetY = hasDecor ? 1.02 : 0.44;
      }

      const baseChip = isSelected ? 'chip-door is-selected' : hasDecor ? 'chip-full' : 'chip-ice';
      labels.push({
        id: `decor-slot-${rec.slot.id}`,
        position: new THREE.Vector3(rec.slot.x, rec.slot.y + offsetY, rec.slot.z),
        text: `🛋️ ${rec.slot.name}`,
        className: `${baseChip} is-clickable is-decor-pin`,
        clickable: true,
      });
    }
    return labels;
  }

  public getCatTreeWorldPos(activeFloor: SafeHouseFloor): THREE.Vector3 | null {
    const placed = gameStore.getState().placedDecorations;
    for (const slot of DECOR_SLOTS) {
      if (slot.floor !== activeFloor) continue;
      if (placed[slot.id] === 'furn_cat_tree') {
        return new THREE.Vector3(slot.x, slot.y, slot.z);
      }
    }
    return null;
  }

  public update(dt: number, activeFloor: SafeHouseFloor): void {
    this.animClock += dt;
    const t = this.animClock;

    for (const rec of this.slots.values()) {
      if (rec.slot.floor !== activeFloor) continue;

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
    }
  }
}
