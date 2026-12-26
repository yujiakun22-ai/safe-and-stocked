import * as THREE from 'three';
import type { ShopBuildingDef } from '../data/locations';
import { mergeStaticSubtree, optimizeRoundedBox } from './batching';
import { getAwningStripeTexture, getSignboardTexture } from './districtTextures';
import { getHazardStripeTexture, getWovenRugTexture } from './materials';

export interface ShopPropBox {
  localX: number;
  localZ: number;
  halfW: number;
  halfD: number;
}

function mat(
  color: number,
  roughness = 0.52,
  metalness = 0.08,
  extra: Partial<THREE.MeshStandardMaterialParameters> = {}
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
}

function colorizeGeo<T extends THREE.BufferGeometry>(geom: T, hex: number): T {
  const pos = geom.getAttribute('position');
  const c = new THREE.Color(hex);
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  geom.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geom;
}

/**
 * Builds the entire cutaway roof, parapets, storefront facade (north or south facing),
 * camera-facing south back wall (for South-Row shops so cutaways are 100% unobstructed!),
 * south-readable marquee neon signboard, and all 7 iconic shop rooftop landmarks.
 * ZERO PointLights — pure high-emissive bloom materials for 60fps performance.
 */
export function buildShopCutawayFacadeAndRoof(
  def: ShopBuildingDef,
  isApoc: boolean,
  cutawayGroup: THREE.Group,
  hvacFans: THREE.Object3D[],
  onNeonLandmark: (landmark: THREE.Group) => void
): void {
  const halfW = def.width / 2;
  const halfD = def.depth / 2;
  const wallH = def.wallHeight;
  const doorH = Math.min(2.12, wallH - 0.52);
  const isSouthRow = def.facing === 'north';
  const facadeZ = isSouthRow ? -halfD + 0.11 : halfD - 0.11;
  const outwardSign = isSouthRow ? -1 : 1;

  // Per-shop vertex-colored matte clay & painted-enamel materials (each shop fades opacity independently!)
  const shopVCMatte = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0.02 });
  const shopVCMetal = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.48, metalness: 0.25 });

  const glassColorMap: Record<ShopBuildingDef['id'], [number, number]> = {
    supermarket: [0xfff0cc, 0xf2c36b],
    pharmacy: [0xdaf7eb, 0x80dbb5],
    hardware: [0xffe7c9, 0xe8a560],
    outdoor_depot: [0xdaf2fa, 0x7ec8e0],
    snack_mart: [0xffe1d4, 0xf0937a],
    pet_cafe: [0xfff0d4, 0xf0be6c],
    bath_living: [0xf3e5fc, 0xc79de8],
  };
  const [glassHex, glassEmissive] = glassColorMap[def.id];
  const glassMat = new THREE.MeshStandardMaterial({
    color: glassHex,
    emissive: glassEmissive,
    emissiveIntensity: isApoc ? 0.26 : 0.18,
    transparent: true,
    opacity: 0.54,
    roughness: 0.22,
    metalness: 0.06,
  });

  // 1. Storefront Entrance Facade (at +halfD for North Row, -halfD for South Row)
  const doorLeftEdge = def.doorLocalX - def.doorWidth / 2;
  const doorRightEdge = def.doorLocalX + def.doorWidth / 2;
  const leftSpan = doorLeftEdge - -halfW;
  const rightSpan = halfW - doorRightEdge;

  const buildWindowBay = (centerX: number, spanW: number) => {
    if (spanW < 0.4) return;
    const lowerH = Math.min(0.84, doorH * 0.4);
    const lower = new THREE.Mesh(colorizeGeo(optimizeRoundedBox(spanW, lowerH, 0.22, 1, 0.025), def.wallColor), shopVCMatte);
    lower.position.set(centerX, lowerH / 2, facadeZ);
    lower.castShadow = true;
    lower.receiveShadow = true;

    const upperH = Math.max(0.28, wallH - doorH);
    const upper = new THREE.Mesh(colorizeGeo(optimizeRoundedBox(spanW, upperH, 0.22, 1, 0.025), def.wallColor), shopVCMatte);
    upper.position.set(centerX, doorH + upperH / 2, facadeZ);
    upper.castShadow = true;
    upper.receiveShadow = true;

    const pillarW = 0.24;
    const winH = Math.max(0.5, doorH - lowerH);
    const pilLeft = new THREE.Mesh(colorizeGeo(new THREE.BoxGeometry(pillarW, winH, 0.22), def.wallColor), shopVCMatte);
    pilLeft.position.set(centerX - spanW / 2 + pillarW / 2, lowerH + winH / 2, facadeZ);
    pilLeft.castShadow = true;
    pilLeft.receiveShadow = true;
    const pilRight = new THREE.Mesh(colorizeGeo(new THREE.BoxGeometry(pillarW, winH, 0.22), def.wallColor), shopVCMatte);
    pilRight.position.set(centerX + spanW / 2 - pillarW / 2, lowerH + winH / 2, facadeZ);
    pilRight.castShadow = true;
    pilRight.receiveShadow = true;

    const winW = Math.max(0.4, spanW - pillarW * 2 - 0.04);
    const glass = new THREE.Mesh(new THREE.BoxGeometry(winW, Math.max(0.42, winH - 0.08), 0.06), glassMat);
    glass.position.set(centerX, lowerH + winH / 2, facadeZ);
    const sill = new THREE.Mesh(colorizeGeo(new THREE.BoxGeometry(winW + 0.16, 0.09, 0.3), 0xf4f0e8), shopVCMatte);
    sill.position.set(centerX, lowerH, facadeZ + outwardSign * 0.04);

    cutawayGroup.add(lower, upper, pilLeft, pilRight, glass, sill);
  };

  buildWindowBay(-halfW + leftSpan / 2, leftSpan);
  buildWindowBay(doorRightEdge + rightSpan / 2, rightSpan);

  const transomH = Math.max(0.28, wallH - doorH);
  const transom = new THREE.Mesh(
    colorizeGeo(new THREE.BoxGeometry(def.doorWidth + 0.08, transomH, 0.22), def.wallColor),
    shopVCMatte
  );
  transom.position.set(def.doorLocalX, doorH + transomH / 2, facadeZ);
  transom.castShadow = true;
  transom.receiveShadow = true;

  const doorHeaderTrim = new THREE.Mesh(colorizeGeo(new THREE.BoxGeometry(def.doorWidth + 0.22, 0.12, 0.28), 0x6c7886), shopVCMetal);
  doorHeaderTrim.position.set(def.doorLocalX, doorH, facadeZ + outwardSign * 0.02);
  cutawayGroup.add(transom, doorHeaderTrim);

  // 1b. For South-Row shops (facing: 'north'), put the camera-facing SOUTH back wall (+halfD)
  // directly inside cutawayGroup so opening the shop yields a 100% unobstructed dollhouse cutaway!
  if (isSouthRow) {
    const southWallZ = halfD - 0.11;
    const southBackWall = new THREE.Mesh(
      colorizeGeo(optimizeRoundedBox(def.width, wallH, 0.22, 1, 0.03), def.wallColor),
      shopVCMatte
    );
    southBackWall.position.set(0, wallH / 2, southWallZ);
    southBackWall.castShadow = true;
    southBackWall.receiveShadow = true;

    // Architectural decorative wainscot trim & warm recessed back-wall accents facing +Z
    const baseBand = new THREE.Mesh(
      colorizeGeo(new THREE.BoxGeometry(def.width + 0.04, 0.62, 0.26), def.roofColor),
      shopVCMatte
    );
    baseBand.position.set(0, 0.31, southWallZ);
    baseBand.receiveShadow = true;

    const accentTrim = new THREE.Mesh(
      colorizeGeo(new THREE.BoxGeometry(def.width - 0.5, 0.11, 0.06), def.accentColor),
      shopVCMatte
    );
    accentTrim.position.set(0, wallH - 0.28, halfD + 0.02);

    // Subtle frosted transom clerestory windows on south facade so rear view feels warm & alive
    for (const wx of [-halfW * 0.52, halfW * 0.52]) {
      const rearWin = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.56, 0.06), glassMat);
      rearWin.position.set(wx, wallH * 0.62, halfD + 0.01);
      const rearFrame = new THREE.Mesh(colorizeGeo(new THREE.BoxGeometry(1.58, 0.08, 0.12), 0xf4f0e8), shopVCMatte);
      rearFrame.position.set(wx, wallH * 0.62 - 0.31, halfD + 0.03);
      cutawayGroup.add(rearWin, rearFrame);
    }

    cutawayGroup.add(southBackWall, baseBand, accentTrim);
  }

  // 2. Storefront Matte Enamel Signboard — ALWAYS facing SOUTH (+Z) so readable from Overview & Follow-Cam!
  const signW = def.width - 1.05;
  const signTex = getSignboardTexture(def, isApoc);
  const signY = isSouthRow ? wallH + 0.42 : wallH + 0.36;
  const signBack = new THREE.Mesh(colorizeGeo(optimizeRoundedBox(signW + 0.16, 0.92, 0.22, 1, 0.04), 0xf4f0e8), shopVCMatte);
  signBack.position.set(0, signY, halfD + 0.06);
  signBack.castShadow = true;
  signBack.receiveShadow = true;

  const signFace = new THREE.Mesh(
    new THREE.PlaneGeometry(signW, 0.78),
    new THREE.MeshStandardMaterial({
      map: signTex,
      emissive: 0xffffff,
      emissiveMap: signTex,
      emissiveIntensity: isApoc ? 0.38 : 0.22,
      roughness: 0.42,
    })
  );
  signFace.position.set(0, signY, halfD + 0.18);
  cutawayGroup.add(signBack, signFace);

  // 3. Shop-Specific Storefront Awning / Canopy (placed at street entrance: +halfD for North Row, -halfD for South Row!)
  const awningZ = isSouthRow ? -halfD - 0.34 : halfD + 0.34;
  const awningTilt = isSouthRow ? -0.24 : 0.24;
  const awningY = isSouthRow ? doorH + 0.16 : 2.34;

  if (def.id === 'supermarket') {
    const awning = new THREE.Mesh(
      optimizeRoundedBox(def.width - 0.55, 0.12, 0.88, 1, 0.03),
      new THREE.MeshStandardMaterial({
        map: getAwningStripeTexture('#e8943e', '#fff6e6', 'supermarket'),
        roughness: 0.72,
      })
    );
    awning.position.set(0, awningY, awningZ);
    awning.rotation.x = awningTilt;
    awning.castShadow = true;
    cutawayGroup.add(awning);
  } else if (def.id === 'pharmacy') {
    const canopy = new THREE.Mesh(
      colorizeGeo(optimizeRoundedBox(def.width - 0.48, 0.14, 0.78, 1, 0.04), 0xf5fbf8),
      shopVCMatte
    );
    canopy.position.set(0, 2.38, awningZ);
    canopy.castShadow = true;
    canopy.receiveShadow = true;
    const ledStrip = new THREE.Mesh(
      new THREE.BoxGeometry(def.width - 0.66, 0.055, 0.08),
      new THREE.MeshStandardMaterial({
        color: 0x7ddbb0,
        emissive: 0x62cc9c,
        emissiveIntensity: 0.28,
        roughness: 0.45,
      })
    );
    ledStrip.position.set(0, 2.33, halfD + 0.7);
    cutawayGroup.add(canopy, ledStrip);
  } else if (def.id === 'hardware') {
    const rollerBox = new THREE.Mesh(
      colorizeGeo(optimizeRoundedBox(def.doorWidth + 0.6, 0.46, 0.48, 1, 0.04), 0x6c7886),
      shopVCMetal
    );
    rollerBox.position.set(0, 2.32, halfD + 0.18);
    rollerBox.castShadow = true;
    const hazardBand = new THREE.Mesh(
      new THREE.BoxGeometry(def.doorWidth + 0.54, 0.14, 0.04),
      new THREE.MeshStandardMaterial({ map: getHazardStripeTexture(), roughness: 0.62 })
    );
    hazardBand.position.set(0, 2.18, halfD + 0.43);

    const sconceMat = new THREE.MeshStandardMaterial({
      color: 0xfff3d6,
      emissive: 0xf5b856,
      emissiveIntensity: 0.42,
      roughness: 0.35,
    });
    for (const sx of [-def.doorWidth / 2 - 0.42, def.doorWidth / 2 + 0.42]) {
      const sconce = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), sconceMat);
      sconce.position.set(sx, 2.1, halfD + 0.12);
      cutawayGroup.add(sconce);
    }
    cutawayGroup.add(rollerBox, hazardBand);
  } else if (def.id === 'outdoor_depot') {
    // Clean matte coastal slate-blue camp canopy + pastel sky enamel trim strip
    const canopy = new THREE.Mesh(
      colorizeGeo(optimizeRoundedBox(def.width - 0.5, 0.14, 0.84, 1, 0.04), 0x537c91),
      shopVCMetal
    );
    canopy.position.set(0, 2.36, awningZ);
    canopy.rotation.x = 0.14;
    canopy.castShadow = true;
    const ledStrip = new THREE.Mesh(
      new THREE.BoxGeometry(def.width - 0.68, 0.06, 0.08),
      new THREE.MeshStandardMaterial({
        color: 0xa8e0f0,
        emissive: 0x72c8e0,
        emissiveIntensity: 0.28,
        roughness: 0.45,
      })
    );
    ledStrip.position.set(0, 2.28, halfD + 0.72);
    cutawayGroup.add(canopy, ledStrip);
  } else if (def.id === 'snack_mart') {
    // North street entrance coral-cream awning + soft warm izakaya paper lantern row!
    const awning = new THREE.Mesh(
      optimizeRoundedBox(def.width - 0.55, 0.12, 0.82, 1, 0.03),
      new THREE.MeshStandardMaterial({
        map: getAwningStripeTexture('#de5c52', '#fff5e4', 'snack_mart'),
        roughness: 0.72,
      })
    );
    awning.position.set(0, awningY, awningZ);
    awning.rotation.x = awningTilt;
    cutawayGroup.add(awning);

    const lanternMat = new THREE.MeshStandardMaterial({
      color: 0xffd5bd,
      emissive: 0xf07a56,
      emissiveIntensity: 0.44,
      roughness: 0.45,
    });
    for (const lx of [-2.4, -1.35, 1.35, 2.4]) {
      const l = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), lanternMat);
      l.scale.set(0.85, 1.18, 0.85);
      l.position.set(lx, doorH - 0.04, -halfD - 0.44);
      cutawayGroup.add(l);
    }
  } else if (def.id === 'pet_cafe') {
    // Warm honey-cream striped pet cafe awning on north entrance
    const awning = new THREE.Mesh(
      optimizeRoundedBox(def.width - 0.55, 0.12, 0.8, 1, 0.03),
      new THREE.MeshStandardMaterial({
        map: getAwningStripeTexture('#f0ad4a', '#fff8eb', 'pet_cafe'),
        roughness: 0.72,
      })
    );
    awning.position.set(0, awningY, awningZ);
    awning.rotation.x = awningTilt;
    cutawayGroup.add(awning);
  } else {
    // bath_living: Pastel lavender-cream boutique awning + matte enamel pastel strip on north entrance
    const awning = new THREE.Mesh(
      optimizeRoundedBox(def.width - 0.55, 0.12, 0.82, 1, 0.03),
      new THREE.MeshStandardMaterial({
        map: getAwningStripeTexture('#ad82d9', '#f9f4ff', 'bath_living'),
        roughness: 0.72,
      })
    );
    awning.position.set(0, awningY, awningZ);
    awning.rotation.x = awningTilt;
    const led = new THREE.Mesh(
      new THREE.BoxGeometry(def.width - 0.8, 0.05, 0.07),
      new THREE.MeshStandardMaterial({
        color: 0xdfc2f5,
        emissive: 0xc298e8,
        emissiveIntensity: 0.28,
        roughness: 0.45,
      })
    );
    led.position.set(0, awningY - 0.1, -halfD - 0.66);
    cutawayGroup.add(awning, led);
  }

  // 4. Physical Roof Deck + Parapet Walls
  const roofDeck = new THREE.Mesh(
    colorizeGeo(optimizeRoundedBox(def.width + 0.16, 0.24, def.depth + 0.16, 1, 0.04), def.roofColor),
    shopVCMatte
  );
  roofDeck.position.set(0, wallH + 0.04, 0);
  roofDeck.castShadow = true;
  roofDeck.receiveShadow = true;
  cutawayGroup.add(roofDeck);

  const parH = 0.32;
  const parNorth = new THREE.Mesh(colorizeGeo(new THREE.BoxGeometry(def.width + 0.16, parH, 0.22), def.roofColor), shopVCMatte);
  parNorth.position.set(0, wallH + 0.22, -halfD);
  parNorth.receiveShadow = true;
  const parLeft = new THREE.Mesh(colorizeGeo(new THREE.BoxGeometry(0.22, parH, def.depth + 0.16), def.roofColor), shopVCMatte);
  parLeft.position.set(-halfW, wallH + 0.22, 0);
  parLeft.receiveShadow = true;
  const parRight = new THREE.Mesh(colorizeGeo(new THREE.BoxGeometry(0.22, parH, def.depth + 0.16), def.roofColor), shopVCMatte);
  parRight.position.set(halfW, wallH + 0.22, 0);
  parRight.receiveShadow = true;
  const parAccent = new THREE.Mesh(colorizeGeo(new THREE.BoxGeometry(def.width + 0.22, 0.09, 0.24), def.accentColor), shopVCMatte);
  parAccent.position.set(0, wallH + 0.18, halfD + 0.04);
  parAccent.receiveShadow = true;
  cutawayGroup.add(parNorth, parLeft, parRight, parAccent);

  // 5. Iconic Shop-Specific Rooftop Architectural Landmarks (all 7 distinct!)
  if (def.id === 'supermarket') {
    const bladeMat = mat(0xe6edf2, 0.48, 0.25);
    for (const [hx, hz] of [
      [-1.85, -1.35],
      [1.55, -1.65],
    ]) {
      const box = new THREE.Mesh(colorizeGeo(optimizeRoundedBox(1.45, 0.62, 1.15, 1, 0.05), 0xb5c2cf), shopVCMetal);
      box.position.set(hx, wallH + 0.45, hz);
      const fanRing = new THREE.Mesh(colorizeGeo(new THREE.CylinderGeometry(0.36, 0.36, 0.1, 10), 0x627080), shopVCMetal);
      fanRing.position.set(hx, wallH + 0.78, hz);

      const rotor = new THREE.Group();
      rotor.position.set(hx, wallH + 0.84, hz);
      const blade1 = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.03, 0.12), bladeMat);
      const blade2 = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.03, 0.58), bladeMat);
      rotor.add(blade1, blade2);
      mergeStaticSubtree(rotor);
      rotor.userData.noMerge = true;
      hvacFans.push(rotor);

      cutawayGroup.add(box, fanRing, rotor);
    }
    const duct = new THREE.Mesh(colorizeGeo(new THREE.BoxGeometry(2.5, 0.26, 0.28), 0xc9d4de), shopVCMetal);
    duct.position.set(-0.15, wallH + 0.34, -1.5);
    const roofCrate = new THREE.Mesh(colorizeGeo(optimizeRoundedBox(1.25, 0.44, 0.85, 1, 0.04), 0xe5ad52), shopVCMatte);
    roofCrate.position.set(0.2, wallH + 0.36, 1.2);
    cutawayGroup.add(duct, roofCrate);
  } else if (def.id === 'pharmacy') {
    const skylightFrame = new THREE.Mesh(
      colorizeGeo(optimizeRoundedBox(2.8, 0.28, 2.2, 1, 0.04), 0xf0f8f4),
      shopVCMatte
    );
    skylightFrame.position.set(0, wallH + 0.26, -0.75);
    const skylightGlass = new THREE.Mesh(
      new THREE.BoxGeometry(2.48, 0.18, 1.88),
      new THREE.MeshStandardMaterial({
        color: 0xe2f8f0,
        emissive: 0x9ce3c6,
        emissiveIntensity: 0.22,
        roughness: 0.22,
      })
    );
    skylightGlass.position.set(0, wallH + 0.38, -0.75);
    cutawayGroup.add(skylightFrame, skylightGlass);

    // Iconic 3D Painted Matte Mint-Enamel Toy Cross `+`
    const crossGroup = new THREE.Group();
    crossGroup.position.set(0, wallH + 1.48, halfD - 0.65);

    const crossStand = new THREE.Mesh(colorizeGeo(new THREE.CylinderGeometry(0.08, 0.11, 0.72, 8), 0x6c7886), shopVCMetal);
    crossStand.position.y = -0.82;
    const neonCrossMat = new THREE.MeshStandardMaterial({
      color: 0x5cc996,
      emissive: 0x5cc996,
      emissiveIntensity: 0.34,
      roughness: 0.42,
    });
    const vBar = new THREE.Mesh(optimizeRoundedBox(0.36, 1.18, 0.24, 1, 0.05), neonCrossMat);
    const hBar = new THREE.Mesh(optimizeRoundedBox(1.18, 0.36, 0.24, 1, 0.05), neonCrossMat);
    const rimV = new THREE.Mesh(colorizeGeo(new THREE.BoxGeometry(0.44, 1.26, 0.16), 0xf7f4ec), shopVCMatte);
    const rimH = new THREE.Mesh(colorizeGeo(new THREE.BoxGeometry(1.26, 0.44, 0.16), 0xf7f4ec), shopVCMatte);
    crossGroup.add(crossStand, rimV, rimH, vBar, hBar);
    mergeStaticSubtree(crossGroup);
    crossGroup.userData.noMerge = true;

    cutawayGroup.add(crossGroup);
    onNeonLandmark(crossGroup);
  } else if (def.id === 'hardware') {
    const slopedDeck = new THREE.Mesh(
      colorizeGeo(new THREE.BoxGeometry(def.width - 0.18, 0.16, def.depth - 0.4), 0x8c7769),
      shopVCMetal
    );
    slopedDeck.position.set(0, wallH + 0.46, -0.1);
    slopedDeck.rotation.x = 0.075;
    slopedDeck.castShadow = true;
    cutawayGroup.add(slopedDeck);

    for (let rx = -def.width / 2 + 0.45; rx <= def.width / 2 - 0.45; rx += 0.56) {
      const rib = new THREE.Mesh(colorizeGeo(new THREE.BoxGeometry(0.11, 0.08, def.depth - 0.52), 0xa68e7d), shopVCMetal);
      rib.position.set(rx, wallH + 0.56, -0.1);
      rib.rotation.x = 0.075;
      cutawayGroup.add(rib);
    }

    const galvMat = mat(0xd4dde6, 0.45, 0.3);
    for (const [vx, vz] of [
      [-1.65, -1.4],
      [1.65, -1.4],
    ]) {
      const base = new THREE.Mesh(colorizeGeo(new THREE.CylinderGeometry(0.28, 0.34, 0.42, 10), 0xd4dde6), shopVCMetal);
      base.position.set(vx, wallH + 0.72, vz);
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.32, 10, 8), galvMat);
      cap.scale.set(1, 0.78, 1);
      cap.position.set(vx, wallH + 1.02, vz);
      cap.userData.noMerge = true;
      hvacFans.push(cap);
      cutawayGroup.add(base, cap);
    }

    const emblemBar = new THREE.Mesh(
      new THREE.BoxGeometry(2.6, 0.14, 0.14),
      new THREE.MeshStandardMaterial({
        color: 0xf09d54,
        emissive: 0xe88d42,
        emissiveIntensity: 0.32,
        roughness: 0.45,
      })
    );
    emblemBar.position.set(0, wallH + 0.94, halfD - 0.35);
    cutawayGroup.add(emblemBar);
  } else if (def.id === 'outdoor_depot') {
    // Rooftop Solar Test Array (3 tilted matte ceramic slate-blue PV panels) + Rotating Satellite Dish!
    const pvMat = new THREE.MeshStandardMaterial({
      color: 0x455f7a,
      emissive: 0x4d7ea8,
      emissiveIntensity: 0.16,
      roughness: 0.35,
      metalness: 0.3,
    });
    for (const [sx, sz] of [
      [-1.55, -1.35],
      [0.0, -1.35],
      [-1.55, 0.65],
    ]) {
      const rack = new THREE.Group();
      rack.position.set(sx, wallH + 0.44, sz);
      rack.rotation.x = 0.32;
      const frame = new THREE.Mesh(colorizeGeo(new THREE.BoxGeometry(1.32, 0.06, 1.05), 0xe2eaf0), shopVCMetal);
      const cells = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.075, 0.92), pvMat);
      const strut = new THREE.Mesh(colorizeGeo(new THREE.BoxGeometry(0.14, 0.34, 0.14), 0x667885), shopVCMetal);
      strut.position.set(0, -0.18, -0.12);
      rack.add(frame, cells, strut);
      cutawayGroup.add(rack);
    }

    // Parabolic Expedition Satellite Dish on east roof corner (gently rotates!)
    const dishBase = new THREE.Mesh(colorizeGeo(new THREE.CylinderGeometry(0.24, 0.32, 0.46, 10), 0x6c7d8a), shopVCMetal);
    dishBase.position.set(1.68, wallH + 0.38, 0.65);
    cutawayGroup.add(dishBase);

    const dishPivot = new THREE.Group();
    dishPivot.position.set(1.68, wallH + 0.78, 0.65);
    const dishBowl = new THREE.Mesh(
      colorizeGeo(new THREE.SphereGeometry(0.62, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.42), 0xf2f7fa),
      shopVCMatte
    );
    dishBowl.rotation.x = -Math.PI * 0.68;
    const feedRod = new THREE.Mesh(colorizeGeo(new THREE.CylinderGeometry(0.03, 0.03, 0.52, 6), 0x596b78), shopVCMetal);
    feedRod.rotation.x = Math.PI * 0.32;
    feedRod.position.set(0, 0.16, 0.24);
    const feedTip = new THREE.Mesh(
      new THREE.SphereGeometry(0.08, 8, 6),
      new THREE.MeshStandardMaterial({ color: 0xd4f2fa, emissive: 0x6ecae3, emissiveIntensity: 0.4, roughness: 0.35 })
    );
    feedTip.position.set(0, 0.34, 0.46);
    dishPivot.add(dishBowl, feedRod, feedTip);
    mergeStaticSubtree(dishPivot);
    dishPivot.userData.noMerge = true;
    hvacFans.push(dishPivot);
    cutawayGroup.add(dishPivot);
  } else if (def.id === 'snack_mart') {
    // Cozy Terracotta Hip Roof + Warm Paper Lantern Eaves + Exhaust Chimney!
    const hipCap = new THREE.Mesh(
      colorizeGeo(new THREE.CylinderGeometry(2.2, 3.6, 0.62, 4), 0x9e5854),
      shopVCMatte
    );
    hipCap.rotation.y = Math.PI / 4;
    hipCap.scale.set(1.38, 1, 1.35);
    hipCap.position.set(0, wallH + 0.46, 0);
    cutawayGroup.add(hipCap);

    const ridge = new THREE.Mesh(
      colorizeGeo(optimizeRoundedBox(4.2, 0.16, 0.3, 1, 0.04), 0xf2c45a),
      shopVCMatte
    );
    ridge.position.set(0, wallH + 0.82, 0);
    cutawayGroup.add(ridge);

    // Mini steaming kitchen vent chimney
    const chimney = new THREE.Mesh(colorizeGeo(new THREE.CylinderGeometry(0.2, 0.24, 0.68, 8), 0xa8b4be), shopVCMetal);
    chimney.position.set(-2.1, wallH + 0.62, -0.8);
    cutawayGroup.add(chimney);

    // Soft Warm Coral Paper Izakaya Lantern Row along the south roof eaves
    const lanternMat = new THREE.MeshStandardMaterial({
      color: 0xffd4bd,
      emissive: 0xf07352,
      emissiveIntensity: 0.42,
      roughness: 0.45,
    });
    const capHex = 0x5c4640;
    for (let i = 0; i < 6; i++) {
      const lx = -2.75 + i * 1.1;
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), lanternMat);
      body.scale.set(0.86, 1.2, 0.86);
      body.position.set(lx, wallH - 0.04, halfD + 0.24);
      const topCap = new THREE.Mesh(colorizeGeo(new THREE.CylinderGeometry(0.11, 0.11, 0.05, 8), capHex), shopVCMatte);
      topCap.position.set(lx, wallH + 0.18, halfD + 0.24);
      cutawayGroup.add(body, topCap);
    }
  } else if (def.id === 'pet_cafe') {
    // Adorable 3D Painted Enamel Cat-Ear Rooftop Toy Sign facing South (+Z)!
    const roofPad = new THREE.Mesh(
      colorizeGeo(optimizeRoundedBox(3.4, 0.22, 2.4, 1, 0.05), 0xb0865c),
      shopVCMatte
    );
    roofPad.position.set(0, wallH + 0.24, -0.4);
    cutawayGroup.add(roofPad);

    const catSign = new THREE.Group();
    catSign.position.set(0, wallH + 1.38, halfD - 0.72);

    const stand = new THREE.Mesh(colorizeGeo(new THREE.CylinderGeometry(0.08, 0.11, 0.65, 8), 0x7a5c43), shopVCMetal);
    stand.position.y = -0.78;
    const catGlowMat = new THREE.MeshStandardMaterial({
      color: 0xffe2a3,
      emissive: 0xf5be5b,
      emissiveIntensity: 0.32,
      roughness: 0.45,
    });
    const earPinkMat = new THREE.MeshStandardMaterial({
      color: 0xffb8c9,
      emissive: 0xf28fa8,
      emissiveIntensity: 0.28,
      roughness: 0.45,
    });
    const eyeMat = mat(0x3a2a1e, 0.45, 0.05);

    // Chubby rounded cat head silhouette + twin triangular cat ears!
    const headBack = new THREE.Mesh(colorizeGeo(new THREE.CylinderGeometry(0.76, 0.76, 0.18, 16), 0xa67c52), shopVCMatte);
    headBack.rotation.x = Math.PI / 2;
    const headGlow = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.68, 0.22, 16), catGlowMat);
    headGlow.rotation.x = Math.PI / 2;

    const earL = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.5, 4), catGlowMat);
    earL.position.set(-0.46, 0.64, 0);
    earL.rotation.z = 0.28;
    const earR = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.5, 4), catGlowMat);
    earR.position.set(0.46, 0.64, 0);
    earR.rotation.z = -0.28;

    const inEarL = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.28, 4), earPinkMat);
    inEarL.position.set(-0.45, 0.62, 0.1);
    inEarL.rotation.z = 0.28;
    const inEarR = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.28, 4), earPinkMat);
    inEarR.position.set(0.45, 0.62, 0.1);
    inEarR.rotation.z = -0.28;

    const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), eyeMat);
    eyeL.position.set(-0.24, 0.08, 0.12);
    const eyeR = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), eyeMat);
    eyeR.position.set(0.24, 0.08, 0.12);
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.065, 8, 6), earPinkMat);
    nose.position.set(0, -0.06, 0.13);

    catSign.add(stand, headBack, headGlow, earL, earR, inEarL, inEarR, eyeL, eyeR, nose);
    mergeStaticSubtree(catSign);
    catSign.userData.noMerge = true;
    cutawayGroup.add(catSign);
    onNeonLandmark(catSign);
  } else {
    // bath_living: Pastel Lavender Daylight Skylight Dome + Charming Rooftop Planter Terrace!
    const skyFrame = new THREE.Mesh(
      colorizeGeo(optimizeRoundedBox(2.9, 0.26, 2.3, 1, 0.05), 0xf7f2fc),
      shopVCMatte
    );
    skyFrame.position.set(-0.85, wallH + 0.26, -0.35);
    const skyGlass = new THREE.Mesh(
      new THREE.BoxGeometry(2.55, 0.2, 1.95),
      new THREE.MeshStandardMaterial({
        color: 0xf0e4fa,
        emissive: 0xd1b0eb,
        emissiveIntensity: 0.22,
        roughness: 0.22,
      })
    );
    skyGlass.position.set(-0.85, wallH + 0.38, -0.35);
    cutawayGroup.add(skyFrame, skyGlass);

    // Rooftop wooden planter boxes + stylized greenery & pastel blossoms on east side of terrace
    const bushHex = isApoc ? 0x57994b : 0x68b056;
    for (const [px, pz, bloomHex] of [
      [1.85, -1.45, 0xffb8d9],
      [1.85, 0.1, 0xffe285],
      [1.85, 1.6, 0xd9b3ff],
    ] as [number, number, number][]) {
      const box = new THREE.Mesh(colorizeGeo(optimizeRoundedBox(1.1, 0.34, 0.9, 1, 0.04), 0xb5865a), shopVCMatte);
      box.position.set(px, wallH + 0.32, pz);
      const bush = new THREE.Mesh(colorizeGeo(new THREE.SphereGeometry(0.36, 10, 8), bushHex), shopVCMatte);
      bush.scale.set(1.25, 0.82, 0.95);
      bush.position.set(px, wallH + 0.62, pz);
      const flower = new THREE.Mesh(colorizeGeo(new THREE.SphereGeometry(0.09, 6, 5), bloomHex), shopVCMatte);
      flower.position.set(px + 0.14, wallH + 0.84, pz + 0.1);
      cutawayGroup.add(box, bush, flower);
    }
  }
}

/**
 * Builds bespoke static interior centerpiece vignettes for all 7 shops (batched into interiorStaticGroup,
 * castShadow = false) and returns their exact local collision boxes so hitsShopProp stays 100% synchronized.
 */
export function buildShopCenterpieceDecor(
  def: ShopBuildingDef,
  interiorStaticGroup: THREE.Group
): ShopPropBox[] {
  const boxes: ShopPropBox[] = [];
  const vcMatte = new THREE.MeshLambertMaterial({ vertexColors: true });
  const vcMetal = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.48, metalness: 0.25 });

  if (def.id === 'supermarket') {
    // 1. Checkout Counter tucked neatly in front-east corner
    const g = new THREE.Group();
    g.position.set(2.95, 0.05, 3.32);
    const counter = new THREE.Mesh(colorizeGeo(optimizeRoundedBox(0.72, 0.82, 0.96, 1, 0.04), 0x687e91), vcMatte);
    counter.position.y = 0.41;
    const belt = new THREE.Mesh(colorizeGeo(new THREE.BoxGeometry(0.42, 0.05, 0.78), 0x4d5661), vcMatte);
    belt.position.set(-0.08, 0.84, 0);
    const reg = new THREE.Mesh(colorizeGeo(optimizeRoundedBox(0.3, 0.26, 0.3, 1, 0.03), 0xf0f4f7), vcMatte);
    reg.position.set(0.12, 0.95, 0.22);
    const scr = new THREE.Mesh(
      new THREE.BoxGeometry(0.04, 0.16, 0.22),
      new THREE.MeshStandardMaterial({ color: 0xdff7ed, emissive: 0x67cca0, emissiveIntensity: 0.35, roughness: 0.35 })
    );
    scr.position.set(-0.02, 1.02, 0.22);
    g.add(counter, belt, reg, scr);
    interiorStaticGroup.add(g);
    boxes.push({ localX: 2.95, localZ: 3.32, halfW: 0.4, halfD: 0.5 });

    // 2. Back warehouse stacked shipping pallets tucked cleanly against north wall
    const pal = new THREE.Group();
    pal.position.set(0.68, 0.05, -3.55);
    const wood = new THREE.Mesh(colorizeGeo(new THREE.BoxGeometry(0.88, 0.14, 0.62), 0x9c6e42), vcMatte);
    wood.position.y = 0.07;
    const crate1 = new THREE.Mesh(colorizeGeo(optimizeRoundedBox(0.42, 0.38, 0.48, 1, 0.03), 0xc79563), vcMatte);
    crate1.position.set(-0.18, 0.33, 0);
    const crate2 = new THREE.Mesh(colorizeGeo(optimizeRoundedBox(0.36, 0.34, 0.44, 1, 0.03), 0xd9a870), vcMatte);
    crate2.position.set(0.22, 0.31, -0.02);
    const crateTop = new THREE.Mesh(colorizeGeo(optimizeRoundedBox(0.44, 0.32, 0.4, 1, 0.03), 0x56a3d9), vcMatte);
    crateTop.position.set(0.02, 0.66, 0);
    pal.add(wood, crate1, crate2, crateTop);
    interiorStaticGroup.add(pal);
    boxes.push({ localX: 0.68, localZ: -3.55, halfW: 0.46, halfD: 0.34 });
  } else if (def.id === 'pharmacy') {
    // Compact Rx Glass Counter + Banker's Lamp positioned cleanly between clinic screen & backroom door!
    const g = new THREE.Group();
    g.position.set(-0.22, 0.05, -0.38);
    const base = new THREE.Mesh(colorizeGeo(optimizeRoundedBox(0.88, 0.88, 0.42, 1, 0.04), 0xf0faf6), vcMatte);
    base.position.y = 0.44;
    const mintTrim = new THREE.Mesh(colorizeGeo(new THREE.BoxGeometry(0.92, 0.14, 0.46), 0x34c78a), vcMatte);
    mintTrim.position.y = 0.9;
    const glassShield = new THREE.Mesh(
      new THREE.BoxGeometry(0.82, 0.48, 0.05),
      new THREE.MeshStandardMaterial({
        color: 0xd9fff0,
        transparent: true,
        opacity: 0.36,
        roughness: 0.08,
      })
    );
    glassShield.position.set(0, 1.2, 0.18);

    const rxBadge = new THREE.Mesh(
      new THREE.BoxGeometry(0.46, 0.28, 0.05),
      new THREE.MeshStandardMaterial({ color: 0x63c998, emissive: 0x52bd8a, emissiveIntensity: 0.3, roughness: 0.45 })
    );
    rxBadge.position.set(0, 0.46, 0.22);

    // Soft matte emerald banker's lamp
    const lampBase = new THREE.Mesh(colorizeGeo(new THREE.CylinderGeometry(0.08, 0.1, 0.06, 8), 0xd4a442), vcMatte);
    lampBase.position.set(0.28, 1.0, -0.04);
    const lampStem = new THREE.Mesh(colorizeGeo(new THREE.CylinderGeometry(0.02, 0.02, 0.26, 6), 0xd4a442), vcMatte);
    lampStem.position.set(0.28, 1.15, -0.04);
    const lampShade = new THREE.Mesh(
      optimizeRoundedBox(0.22, 0.12, 0.14, 1, 0.03),
      new THREE.MeshStandardMaterial({ color: 0x5ac48e, emissive: 0x47b57d, emissiveIntensity: 0.38, roughness: 0.35 })
    );
    lampShade.position.set(0.28, 1.29, 0.0);

    for (let i = 0; i < 3; i++) {
      const bottle = new THREE.Mesh(
        colorizeGeo(new THREE.CylinderGeometry(0.045, 0.045, 0.15, 8), i === 1 ? 0xff9442 : 0xffffff),
        vcMatte
      );
      bottle.position.set(-0.3 + i * 0.14, 1.04, -0.02);
      g.add(bottle);
    }

    g.add(base, mintTrim, glassShield, rxBadge, lampBase, lampStem, lampShade);
    interiorStaticGroup.add(g);
    boxes.push({ localX: -0.22, localZ: -0.38, halfW: 0.44, halfD: 0.22 });
  } else if (def.id === 'hardware') {
    // Welding Bay Anvil Bench & Gas Cylinder in NW welding bay (clears blueprint crate & west side door!)
    const g = new THREE.Group();
    g.position.set(-3.18, 0.05, -3.45);
    const stump = new THREE.Mesh(colorizeGeo(optimizeRoundedBox(0.68, 0.56, 0.5, 1, 0.03), 0x687380), vcMetal);
    stump.position.y = 0.28;
    const anvilBase = new THREE.Mesh(colorizeGeo(new THREE.BoxGeometry(0.46, 0.14, 0.24), 0x515b66), vcMetal);
    anvilBase.position.set(-0.04, 0.63, 0);
    const anvilHorn = new THREE.Mesh(colorizeGeo(new THREE.ConeGeometry(0.11, 0.28, 6), 0x75818f), vcMetal);
    anvilHorn.rotation.z = -Math.PI / 2;
    anvilHorn.position.set(0.26, 0.66, 0);
    const tank = new THREE.Mesh(colorizeGeo(new THREE.CylinderGeometry(0.12, 0.12, 0.92, 10), 0xe06052), vcMatte);
    tank.position.set(-0.34, 0.46, -0.22);
    const sparkLight = new THREE.Mesh(
      new THREE.SphereGeometry(0.08, 8, 6),
      new THREE.MeshStandardMaterial({ color: 0xfff0cc, emissive: 0xf2b04b, emissiveIntensity: 0.44, roughness: 0.35 })
    );
    sparkLight.position.set(-0.04, 0.78, 0);
    g.add(stump, anvilBase, anvilHorn, tank, sparkLight);
    interiorStaticGroup.add(g);
    boxes.push({ localX: -3.18, localZ: -3.45, halfW: 0.42, halfD: 0.32 });
  } else if (def.id === 'outdoor_depot') {
    // Miniature Camping Dome Tent centerpiece in front showroom!
    const g = new THREE.Group();
    g.position.set(0.05, 0.05, 1.55);

    const matFloor = new THREE.Mesh(colorizeGeo(optimizeRoundedBox(0.72, 0.06, 0.72, 1, 0.02), 0x5a7a8a), vcMatte);
    matFloor.position.y = 0.03;
    const dome = new THREE.Mesh(
      colorizeGeo(new THREE.SphereGeometry(0.36, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.52), 0x54bcc9),
      vcMatte
    );
    dome.scale.set(1.04, 1.25, 1.04);
    dome.position.y = 0.05;
    // Soft cozy warm amber interior entrance arch of the dome tent
    const tentGlow = new THREE.Mesh(
      new THREE.CircleGeometry(0.19, 12, 0, Math.PI),
      new THREE.MeshStandardMaterial({
        color: 0xffefcc,
        emissive: 0xf5be62,
        emissiveIntensity: 0.42,
        roughness: 0.45,
        side: THREE.DoubleSide,
      })
    );
    tentGlow.position.set(0, 0.08, 0.35);
    // Tiny camp lantern sitting beside the tent door
    const lantern = new THREE.Mesh(
      new THREE.CylinderGeometry(0.055, 0.065, 0.16, 8),
      new THREE.MeshStandardMaterial({ color: 0xfff4d6, emissive: 0xf6c445, emissiveIntensity: 0.45, roughness: 0.35 })
    );
    lantern.position.set(0.32, 0.13, 0.28);

    g.add(matFloor, dome, tentGlow, lantern);
    interiorStaticGroup.add(g);
    boxes.push({ localX: 0.05, localZ: 1.55, halfW: 0.34, halfD: 0.34 });
  } else if (def.id === 'snack_mart') {
    // Cozy Late-Night Oden / Noodle Bar + Warm Paper Lanterns in West Kitchen!
    const g = new THREE.Group();
    g.position.set(-2.35, 0.05, -0.02);

    const barBase = new THREE.Mesh(colorizeGeo(optimizeRoundedBox(1.56, 0.84, 0.58, 1, 0.04), 0x9c6b47), vcMatte);
    barBase.position.y = 0.42;
    const barTop = new THREE.Mesh(colorizeGeo(optimizeRoundedBox(1.64, 0.1, 0.66, 1, 0.03), 0xcfa06e), vcMatte);
    barTop.position.y = 0.88;

    // Stainless oden steamer vat with warm appetizing broth compartments
    const vat = new THREE.Mesh(colorizeGeo(new THREE.BoxGeometry(0.92, 0.18, 0.42), 0xdbe3ea), vcMetal);
    vat.position.set(-0.15, 0.98, 0);
    const broth = new THREE.Mesh(
      new THREE.BoxGeometry(0.8, 0.06, 0.32),
      new THREE.MeshStandardMaterial({ color: 0xf2b974, emissive: 0xe69545, emissiveIntensity: 0.32, roughness: 0.32 })
    );
    broth.position.set(-0.15, 1.06, 0);

    // Mini bowls & condiment jars on counter
    for (const bx of [0.46, 0.64]) {
      const bowl = new THREE.Mesh(colorizeGeo(new THREE.CylinderGeometry(0.08, 0.05, 0.09, 8), 0xde5952), vcMatte);
      bowl.position.set(bx, 0.98, 0.06);
      g.add(bowl);
    }

    // Overhead timber rail + 3 warm paper lanterns above the oden bar!
    const rail = new THREE.Mesh(colorizeGeo(new THREE.BoxGeometry(1.62, 0.07, 0.07), 0x7a5238), vcMatte);
    rail.position.set(0, 1.82, 0);
    const postL = new THREE.Mesh(colorizeGeo(new THREE.BoxGeometry(0.07, 0.94, 0.07), 0x7a5238), vcMatte);
    postL.position.set(-0.74, 1.38, 0);
    const postR = postL.clone();
    postR.position.x = 0.74;
    const pLanternMat = new THREE.MeshStandardMaterial({
      color: 0xffead1,
      emissive: 0xf29352,
      emissiveIntensity: 0.44,
      roughness: 0.45,
    });
    for (const lx of [-0.46, 0, 0.46]) {
      const lan = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), pLanternMat);
      lan.scale.set(0.85, 1.18, 0.85);
      lan.position.set(lx, 1.62, 0);
      g.add(lan);
    }

    g.add(barBase, barTop, vat, broth, rail, postL, postR);
    interiorStaticGroup.add(g);
    boxes.push({ localX: -2.35, localZ: -0.02, halfW: 0.84, halfD: 0.36 });
  } else if (def.id === 'pet_cafe') {
    // 1. Miniature Multi-Tier Cat Tree + Cozy Cushions + Sleeping Mini Tabby Cat!
    const ct = new THREE.Group();
    ct.position.set(0.0, 0.05, -1.28);
    const base = new THREE.Mesh(colorizeGeo(new THREE.CylinderGeometry(0.3, 0.32, 0.1, 12), 0xe6cfa8), vcMatte);
    base.position.y = 0.05;
    const post1 = new THREE.Mesh(colorizeGeo(new THREE.CylinderGeometry(0.055, 0.055, 0.72, 8), 0xc49c6e), vcMatte);
    post1.position.set(-0.08, 0.43, 0);
    const post2 = new THREE.Mesh(colorizeGeo(new THREE.CylinderGeometry(0.05, 0.05, 1.2, 8), 0xc49c6e), vcMatte);
    post2.position.set(0.1, 0.68, -0.05);
    const midPerch = new THREE.Mesh(colorizeGeo(new THREE.CylinderGeometry(0.21, 0.21, 0.08, 12), 0xf5dfb8), vcMatte);
    midPerch.position.set(-0.08, 0.81, 0);
    const topPerch = new THREE.Mesh(colorizeGeo(new THREE.CylinderGeometry(0.24, 0.24, 0.09, 12), 0xffd175), vcMatte);
    topPerch.position.set(0.1, 1.3, -0.05);
    // Adorable miniature orange tabby loaf sleeping on the top perch!
    const catBody = new THREE.Mesh(colorizeGeo(new THREE.SphereGeometry(0.14, 10, 8), 0xf29a38), vcMatte);
    catBody.scale.set(1.25, 0.8, 0.92);
    catBody.position.set(0.1, 1.44, -0.05);
    const catHead = new THREE.Mesh(colorizeGeo(new THREE.SphereGeometry(0.095, 8, 6), 0xf7ac4a), vcMatte);
    catHead.position.set(0.22, 1.5, 0.02);
    // Cozy pastel floor cushion beside cat tree
    const cushion = new THREE.Mesh(colorizeGeo(new THREE.CylinderGeometry(0.2, 0.22, 0.09, 12), 0xff9eb5), vcMatte);
    cushion.position.set(-0.22, 0.055, 0.18);
    ct.add(base, post1, post2, midPerch, topPerch, catBody, catHead, cushion);
    interiorStaticGroup.add(ct);
    boxes.push({ localX: 0.0, localZ: -1.28, halfW: 0.28, halfD: 0.28 });

    // 2. Pet Grooming Tub in East Grooming Alcove
    const tub = new THREE.Group();
    tub.position.set(2.35, 0.05, 0.08);
    const tubBody = new THREE.Mesh(colorizeGeo(optimizeRoundedBox(1.12, 0.72, 0.56, 1, 0.06), 0xf7f2eb), vcMatte);
    tubBody.position.y = 0.36;
    const tubWater = new THREE.Mesh(
      new THREE.BoxGeometry(0.94, 0.06, 0.4),
      new THREE.MeshStandardMaterial({ color: 0xc9f0fa, emissive: 0x8ad8ed, emissiveIntensity: 0.22, roughness: 0.18 })
    );
    tubWater.position.set(0, 0.72, 0);
    const faucet = new THREE.Mesh(colorizeGeo(new THREE.CylinderGeometry(0.03, 0.03, 0.34, 8), 0xd4e2ed), vcMetal);
    faucet.position.set(0.42, 0.88, -0.18);
    const ducky = new THREE.Mesh(colorizeGeo(new THREE.SphereGeometry(0.07, 8, 6), 0xffda3d), vcMatte);
    ducky.position.set(-0.18, 0.78, 0.04);
    tub.add(tubBody, tubWater, faucet, ducky);
    interiorStaticGroup.add(tub);
    boxes.push({ localX: 2.35, localZ: 0.08, halfW: 0.6, halfD: 0.32 });
  } else {
    // bath_living: Scandinavian Living Room Vignette (woven rug + mini armchair + glowing mushroom lamp)
    const rug = new THREE.Mesh(
      new THREE.BoxGeometry(1.95, 0.025, 1.05),
      new THREE.MeshStandardMaterial({ map: getWovenRugTexture(), roughness: 0.88 })
    );
    rug.position.set(-2.35, 0.06, -0.08);
    interiorStaticGroup.add(rug);

    // Compact Scandinavian Pastel Armchair tucked against west wall
    const chair = new THREE.Group();
    chair.position.set(-3.08, 0.05, 0.05);
    const seat = new THREE.Mesh(colorizeGeo(optimizeRoundedBox(0.64, 0.32, 0.58, 1, 0.05), 0xe6d4f5), vcMatte);
    seat.position.y = 0.24;
    const back = new THREE.Mesh(colorizeGeo(optimizeRoundedBox(0.18, 0.54, 0.58, 1, 0.05), 0xd8bef0), vcMatte);
    back.position.set(-0.24, 0.52, 0);
    const armL = new THREE.Mesh(colorizeGeo(optimizeRoundedBox(0.58, 0.16, 0.12, 1, 0.03), 0xd8bef0), vcMatte);
    armL.position.set(0, 0.44, -0.26);
    const armR = armL.clone();
    armR.position.z = 0.26;
    chair.add(seat, back, armL, armR);
    interiorStaticGroup.add(chair);
    boxes.push({ localX: -3.08, localZ: 0.05, halfW: 0.36, halfD: 0.32 });

    // Mini Oak Side Table + Glowing Pastel Mushroom Lamp!
    const tbl = new THREE.Group();
    tbl.position.set(-2.35, 0.05, 0.18);
    const top = new THREE.Mesh(colorizeGeo(new THREE.CylinderGeometry(0.22, 0.22, 0.06, 12), 0xd6b084), vcMatte);
    top.position.y = 0.46;
    const leg = new THREE.Mesh(colorizeGeo(new THREE.CylinderGeometry(0.05, 0.08, 0.44, 8), 0xb89062), vcMatte);
    leg.position.y = 0.22;
    const stem = new THREE.Mesh(colorizeGeo(new THREE.CylinderGeometry(0.055, 0.08, 0.24, 10), 0xfff3e6), vcMatte);
    stem.position.y = 0.6;
    const domeCap = new THREE.Mesh(
      new THREE.SphereGeometry(0.18, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.56),
      new THREE.MeshStandardMaterial({ color: 0xffe4d6, emissive: 0xf5b884, emissiveIntensity: 0.44, roughness: 0.38 })
    );
    domeCap.position.y = 0.68;
    tbl.add(top, leg, stem, domeCap);
    interiorStaticGroup.add(tbl);
    boxes.push({ localX: -2.35, localZ: 0.18, halfW: 0.25, halfD: 0.25 });
  }

  interiorStaticGroup.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.castShadow = false;
      o.receiveShadow = true;
    }
  });

  return boxes;
}
