import * as THREE from 'three';
import { HOME_GATE_POS } from '../data/locations';
import { mergeStaticSubtree, optimizeRoundedBox } from './batching';
import { getHilltopBeamAlphaTexture } from './districtTextures';

export interface HilltopVistaRefs {
  cliffSnowGroup: THREE.Group;
  hilltopWarmMats: THREE.MeshStandardMaterial[];
  hilltopFenceMats: THREE.MeshStandardMaterial[];
  hilltopSearchlightPivot: THREE.Group;
  hilltopSearchlightConeMat: THREE.MeshBasicMaterial;
  hilltopFencePulses: { mesh: THREE.Mesh; t: number }[];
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
 * Towering West Granite Cliffside (x ∈ [-20.0, -13.6], z ∈ [-8.2, +15.8], y = 0..+4.7),
 * Ascending Switchback Mountain Road aligned to HOME_GATE_POS (z = 3.9),
 * Stylized Pine Trees with Blizzard Snow Caps, and Glowing Miniature Hilltop Safe House Vista.
 * ZERO PointLights (pure high-emissive Bloom + volumetric searchlight cone).
 */
export function buildWestCliffAndHilltopVista(scene: THREE.Scene, isApoc: boolean): HilltopVistaRefs {
  const cliffGroup = new THREE.Group();
  cliffGroup.name = 'district_west_cliff_vista';
  scene.add(cliffGroup);

  const staticCliffGroup = new THREE.Group();
  staticCliffGroup.name = 'district_static_cliff';
  cliffGroup.add(staticCliffGroup);

  const cliffSnowGroup = new THREE.Group();
  cliffSnowGroup.name = 'district_cliff_snow';
  cliffGroup.add(cliffSnowGroup);

  const hilltopWarmMats: THREE.MeshStandardMaterial[] = [];
  const hilltopFenceMats: THREE.MeshStandardMaterial[] = [];
  const hilltopFencePulses: { mesh: THREE.Mesh; t: number }[] = [];

  const cliffVCMatte = new THREE.MeshLambertMaterial({ vertexColors: true });
  const cliffVCMetal = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.48, metalness: 0.25 });

  // Extend matte clay diorama base pedestal cleanly beneath the west cliff massif (x ∈ [-20.0, -13.6], z ∈ [-8.2, +15.8])
  const westBase = new THREE.Mesh(
    colorizeGeo(optimizeRoundedBox(6.5, 0.72, 24.4, 1, 0.09), 0x667380),
    cliffVCMatte
  );
  westBase.position.set(-16.85, -0.38, 3.8);
  westBase.receiveShadow = true;
  const westTrim = new THREE.Mesh(
    colorizeGeo(new THREE.BoxGeometry(6.66, 0.1, 24.56), isApoc ? 0x7c8a98 : 0x8c98a6),
    cliffVCMatte
  );
  westTrim.position.set(-16.85, -0.07, 3.8);
  westTrim.receiveShadow = true;
  staticCliffGroup.add(westBase, westTrim);

  const mossHex = isApoc ? 0x57994b : 0x68b056;
  const snowMat = mat(0xf4f9fc, 0.58, 0.02, { emissive: 0xc2ddf0, emissiveIntensity: 0.1 });

  // 1. Multi-tiered Sculpted Sandstone-Clay Cliff Massif spanning full Z ∈ [-8.2, +15.8] (castShadow pruned!)
  const rockBlocks: [number, number, number, number, number, number, number, number, boolean][] = [
    // Summit plateau supporting the miniature Hilltop Safe House (top at y = 4.65)
    [-16.75, 2.32, -1.75, 5.7, 4.65, 6.6, 0, 0xb0a698, false],
    [-17.25, 2.34, -5.65, 4.7, 4.68, 3.9, 0.04, 0x9e9588, true],
    [-14.75, 2.25, -5.4, 2.5, 4.5, 4.2, -0.03, 0xc4baab, true],
    // East-facing cliff buttresses transitioning cleanly toward Supermarket NW edge (x = -10.6)
    [-14.0, 1.85, -2.55, 1.9, 3.7, 4.0, 0.05, 0x9e9588, true],
    [-13.5, 1.35, -5.55, 1.85, 2.7, 3.6, -0.07, 0xb0a698, true],
    [-12.25, 0.68, -4.45, 2.35, 1.36, 4.9, 0.04, 0xc4baab, true],
    [-11.85, 0.36, -0.95, 2.25, 0.72, 3.2, 0.05, 0x9e9588, false],
    [-14.1, 1.4, 1.35, 1.85, 2.8, 2.2, -0.06, 0xb0a698, true],
    // Mid-west cliff crags cradling the ascending switchback road (aligned to HOME_GATE_POS z = 3.9)
    [-17.9, 1.15, 3.1, 3.4, 2.3, 3.6, 0.03, 0x9e9588, false],
    [-16.3, 1.42, 5.0, 3.8, 2.84, 2.8, -0.05, 0xb0a698, true],
    [-18.35, 0.88, 5.9, 2.5, 1.76, 2.6, 0.07, 0xc4baab, true],
    [-14.95, 0.58, 5.85, 2.15, 1.16, 2.1, -0.05, 0x9e9588, false],
    // South-West Sandstone Ridge extension along z ∈ [7.0, 15.6] framing Snack Mart's west flank!
    [-17.2, 2.05, 9.6, 5.0, 4.1, 5.8, -0.03, 0xb0a698, true],
    [-17.5, 1.62, 13.7, 4.5, 3.24, 3.9, 0.04, 0x9e9588, true],
    [-14.55, 1.32, 9.8, 2.3, 2.64, 5.0, 0.06, 0xc4baab, true],
    [-14.6, 0.98, 13.8, 2.4, 1.96, 3.5, -0.05, 0xb0a698, true],
    [-12.2, 0.56, 9.4, 2.45, 1.12, 4.2, -0.04, 0x9e9588, true],
    [-12.1, 0.42, 13.4, 2.4, 0.84, 4.0, 0.05, 0xc4baab, false],
  ];

  for (const [bx, by, bz, bw, bh, bd, ry, bHex, addSnowCap] of rockBlocks) {
    const block = new THREE.Mesh(colorizeGeo(optimizeRoundedBox(bw, bh, bd, 1, 0.14), bHex), cliffVCMatte);
    block.position.set(bx, by, bz);
    block.rotation.y = ry;
    block.receiveShadow = true;
    staticCliffGroup.add(block);

    if (addSnowCap) {
      const moss = new THREE.Mesh(
        colorizeGeo(optimizeRoundedBox(bw * 0.88, 0.12, bd * 0.88, 1, 0.04), mossHex),
        cliffVCMatte
      );
      moss.position.set(bx, by + bh / 2 + 0.03, bz);
      moss.rotation.y = ry;
      moss.receiveShadow = true;
      staticCliffGroup.add(moss);

      const snowCap = new THREE.Mesh(optimizeRoundedBox(bw * 0.9, 0.14, bd * 0.9, 1, 0.05), snowMat);
      snowCap.position.set(bx, by + bh / 2 + 0.07, bz);
      snowCap.rotation.y = ry;
      cliffSnowGroup.add(snowCap);
    }
  }

  // 2. Paved Ascending Switchback Mountain Road Ramp aligned cleanly to HOME_GATE_POS (z = 3.9)!
  const roadAsphaltHex = isApoc ? 0x535e6b : 0x65707d;
  const dashHex = isApoc ? 0xe0bf58 : 0xf2c84b;
  const markerGlowMat = new THREE.MeshStandardMaterial({
    color: 0xfff5db,
    emissive: 0xf6c445,
    emissiveIntensity: 0.5,
    roughness: 0.35,
  });

  const addRoadSegment = (from: THREE.Vector3, to: THREE.Vector3, width: number, markers: number) => {
    const delta = to.clone().sub(from);
    const length = delta.length();
    const horizLen = Math.hypot(delta.x, delta.z);
    const mid = from.clone().add(to).multiplyScalar(0.5);

    const segGroup = new THREE.Group();
    segGroup.position.copy(mid);
    segGroup.rotation.order = 'YXZ';
    segGroup.rotation.y = Math.atan2(delta.x, delta.z);
    segGroup.rotation.x = -Math.atan2(delta.y, Math.max(0.01, horizLen));

    const deck = new THREE.Mesh(
      colorizeGeo(optimizeRoundedBox(width, 0.16, length + 0.25, 1, 0.03), roadAsphaltHex),
      cliffVCMatte
    );
    deck.receiveShadow = true;
    segGroup.add(deck);

    const dashCount = Math.max(2, Math.floor(length / 0.78));
    for (let i = 0; i < dashCount; i++) {
      const t = (i + 0.5) / dashCount - 0.5;
      const dash = new THREE.Mesh(colorizeGeo(new THREE.BoxGeometry(0.09, 0.02, 0.34), dashHex), cliffVCMatte);
      dash.position.set(0, 0.086, t * length);
      dash.receiveShadow = true;
      segGroup.add(dash);
    }

    for (const side of [-1, 1]) {
      const rail = new THREE.Mesh(colorizeGeo(new THREE.BoxGeometry(0.06, 0.07, length + 0.1), 0xdbe2e8), cliffVCMetal);
      rail.position.set(side * (width / 2 - 0.08), 0.26, 0);
      rail.receiveShadow = true;
      segGroup.add(rail);
      for (let m = 0; m < markers; m++) {
        const mt = markers === 1 ? 0 : m / (markers - 1) - 0.5;
        const post = new THREE.Mesh(colorizeGeo(new THREE.CylinderGeometry(0.03, 0.035, 0.34, 6), 0xdbe2e8), cliffVCMetal);
        post.position.set(side * (width / 2 - 0.08), 0.18, mt * (length - 0.4));
        post.receiveShadow = true;
        segGroup.add(post);
        if (side === -1) {
          const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 6), markerGlowMat);
          bulb.position.set(side * (width / 2 - 0.08), 0.38, mt * (length - 0.4));
          segGroup.add(bulb);
        }
      }
    }

    staticCliffGroup.add(segGroup);
  };

  const gateZ = HOME_GATE_POS.z;
  // Lower entry apron directly behind checkpoint gate (z = 3.9)
  addRoadSegment(new THREE.Vector3(-12.9, 0.04, gateZ), new THREE.Vector3(-14.35, 0.24, gateZ), 1.82, 2);
  // Lower switchback ramp climbing westward up cliffside
  addRoadSegment(new THREE.Vector3(-14.2, 0.22, gateZ - 0.02), new THREE.Vector3(-17.45, 2.26, gateZ - 0.65), 1.52, 3);

  // Mid-cliff hairpin turnout landing terrace
  const hairpinPad = new THREE.Mesh(colorizeGeo(new THREE.CylinderGeometry(1.16, 1.28, 0.22, 14), roadAsphaltHex), cliffVCMatte);
  hairpinPad.position.set(-17.85, 2.22, gateZ - 1.35);
  hairpinPad.receiveShadow = true;
  const hairpinBeacon = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), markerGlowMat);
  hairpinBeacon.position.set(-18.65, 2.68, gateZ - 1.35);
  const hairpinPost = new THREE.Mesh(colorizeGeo(new THREE.CylinderGeometry(0.035, 0.04, 0.42, 6), 0xc2d0dc), cliffVCMetal);
  hairpinPost.position.set(-18.65, 2.46, gateZ - 1.35);
  hairpinPost.receiveShadow = true;
  staticCliffGroup.add(hairpinPad, hairpinPost, hairpinBeacon);

  // Upper switchback ramp climbing smoothly from hairpin terrace up to the Hilltop Safe House summit gate!
  addRoadSegment(new THREE.Vector3(-17.58, 2.28, gateZ - 1.9), new THREE.Vector3(-15.45, 4.52, 0.55), 1.4, 3);

  // 3. Stylized Miniature Pine Trees across the North & South West Cliffside + Blizzard Snow Caps
  const pineSpecs: [number, number, number, number][] = [
    [-19.05, 4.66, -5.6, 1.12],
    [-14.25, 4.52, -5.2, 0.98],
    [-18.95, 4.66, 0.25, 1.04],
    [-16.1, 2.84, 5.15, 1.12],
    [-18.45, 1.76, 6.05, 0.96],
    [-12.35, 1.36, -4.65, 1.05],
    [-11.7, 0.72, -1.1, 0.92],
    // South-West cliff pines framing Snack Mart & South Promenade
    [-18.2, 4.1, 8.85, 1.14],
    [-15.9, 4.1, 10.65, 1.02],
    [-18.1, 3.24, 13.85, 1.08],
    [-14.3, 2.64, 9.65, 0.95],
    [-12.25, 1.12, 9.15, 0.98],
    [-12.05, 0.84, 13.6, 1.04],
  ];

  for (const [px, py, pz, scale] of pineSpecs) {
    const tree = new THREE.Group();
    tree.position.set(px, py, pz);
    tree.scale.setScalar(scale);

    const trunk = new THREE.Mesh(colorizeGeo(new THREE.CylinderGeometry(0.08, 0.12, 0.46, 7), 0x8c6244), cliffVCMatte);
    trunk.position.y = 0.23;
    const tier1 = new THREE.Mesh(colorizeGeo(new THREE.ConeGeometry(0.46, 0.66, 7), 0x4d9455), cliffVCMatte);
    tier1.position.y = 0.68;
    const tier2 = new THREE.Mesh(colorizeGeo(new THREE.ConeGeometry(0.36, 0.58, 7), 0x5ea864), cliffVCMatte);
    tier2.position.y = 1.06;
    const tier3 = new THREE.Mesh(colorizeGeo(new THREE.ConeGeometry(0.24, 0.48, 7), 0x72bd74), cliffVCMatte);
    tier3.position.y = 1.4;
    tree.add(trunk, tier1, tier2, tier3);
    tree.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.castShadow = false;
        o.receiveShadow = true;
      }
    });
    staticCliffGroup.add(tree);

    const snowCone = new THREE.Mesh(new THREE.ConeGeometry(0.27, 0.36, 7), snowMat);
    snowCone.position.set(px, py + 1.5 * scale, pz);
    snowCone.scale.setScalar(scale);
    snowCone.receiveShadow = true;
    cliffSnowGroup.add(snowCone);
  }

  // 4. Glowing Miniature Hilltop Safe House Vista perched atop summit (-16.7, 4.65, -1.75)
  const summitOrigin = new THREE.Vector3(-16.7, 4.65, -1.75);
  const summitStatic = new THREE.Group();
  summitStatic.position.copy(summitOrigin);
  staticCliffGroup.add(summitStatic);

  const summitSnowSub = new THREE.Group();
  summitSnowSub.position.copy(summitOrigin);
  cliffSnowGroup.add(summitSnowSub);

  const summitDynamic = new THREE.Group();
  summitDynamic.position.copy(summitOrigin);
  summitDynamic.userData.noMerge = true;
  cliffGroup.add(summitDynamic);

  const hilltopEmissiveGroup = new THREE.Group();
  hilltopEmissiveGroup.position.copy(summitOrigin);
  cliffGroup.add(hilltopEmissiveGroup);

  const grassPad = new THREE.Mesh(colorizeGeo(optimizeRoundedBox(4.85, 0.14, 4.55, 1, 0.04), mossHex), cliffVCMatte);
  grassPad.position.y = 0.05;
  grassPad.receiveShadow = true;
  const summitSnow = new THREE.Mesh(optimizeRoundedBox(4.78, 0.09, 4.48, 1, 0.03), snowMat);
  summitSnow.position.y = 0.11;
  summitStatic.add(grassPad);
  summitSnowSub.add(summitSnow);

  const houseStatic = new THREE.Group();
  houseStatic.position.set(-0.22, 0.12, -0.22);
  summitStatic.add(houseStatic);

  const houseEmissive = new THREE.Group();
  houseEmissive.position.set(-0.22, 0.12, -0.22);
  hilltopEmissiveGroup.add(houseEmissive);

  const houseSnowSub = new THREE.Group();
  houseSnowSub.position.set(-0.22, 0.12, -0.22);
  summitSnowSub.add(houseSnowSub);

  const roofTrim = mat(0x6c7a88, 0.56, 0.18);

  const mainBody = new THREE.Mesh(colorizeGeo(optimizeRoundedBox(2.85, 1.05, 1.95, 1, 0.06), 0xf2ece0), cliffVCMatte);
  mainBody.position.y = 0.52;
  mainBody.castShadow = true;
  mainBody.receiveShadow = true;
  const roofCap = new THREE.Mesh(colorizeGeo(new THREE.BoxGeometry(2.96, 0.14, 2.06), 0x6c7a88), cliffVCMetal);
  roofCap.position.y = 1.08;
  roofCap.receiveShadow = true;
  const woodBase = new THREE.Mesh(colorizeGeo(new THREE.BoxGeometry(2.92, 0.18, 2.02), 0xc99156), cliffVCMatte);
  woodBase.position.y = 0.12;
  woodBase.receiveShadow = true;
  const miniDoor = new THREE.Mesh(colorizeGeo(new THREE.BoxGeometry(0.46, 0.74, 0.08), 0x707d8a), cliffVCMetal);
  miniDoor.position.set(0.95, 0.44, 0.98);
  miniDoor.receiveShadow = true;
  houseStatic.add(mainBody, roofCap, woodBase, miniDoor);

  const warmWindowMat = new THREE.MeshStandardMaterial({
    color: 0xfff6df,
    emissive: 0xffd07a,
    emissiveIntensity: 0.45,
    roughness: 0.28,
  });
  warmWindowMat.userData.noDedupe = true;
  warmWindowMat.userData.baseEmissive = 0.45;
  hilltopWarmMats.push(warmWindowMat);

  const southWin = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.5, 0.06), warmWindowMat);
  southWin.position.set(-0.32, 0.58, 0.98);
  const eastWin = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.52, 1.24), warmWindowMat);
  eastWin.position.set(1.43, 0.58, -0.05);
  houseEmissive.add(southWin, eastWin);

  const fairyMat = new THREE.MeshStandardMaterial({
    color: 0xfff8e2,
    emissive: 0xffd573,
    emissiveIntensity: 0.6,
    roughness: 0.28,
  });
  fairyMat.userData.noDedupe = true;
  fairyMat.userData.baseEmissive = 0.6;
  hilltopWarmMats.push(fairyMat);
  const bulbGeo = new THREE.SphereGeometry(0.048, 6, 5);
  for (let i = 0; i < 6; i++) {
    const b = new THREE.Mesh(bulbGeo, fairyMat);
    b.position.set(-1.25 + i * 0.5, 1.0, 1.06);
    houseEmissive.add(b);
  }
  for (let i = 0; i < 4; i++) {
    const b = new THREE.Mesh(bulbGeo, fairyMat);
    b.position.set(1.5, 1.0, -0.75 + i * 0.5);
    houseEmissive.add(b);
  }

  // 2F Crystal Pastel-Mint Daylight Greenhouse
  const greenFrame = new THREE.Mesh(colorizeGeo(optimizeRoundedBox(1.58, 0.68, 1.18, 1, 0.04), 0x9bd6be), cliffVCMatte);
  greenFrame.position.set(-0.46, 1.48, -0.22);
  greenFrame.receiveShadow = true;
  const greenGlassMat = new THREE.MeshStandardMaterial({
    color: 0xe8faf4,
    emissive: 0xb8ebd9,
    emissiveIntensity: 0.16,
    transparent: true,
    opacity: 0.64,
    roughness: 0.18,
  });
  greenGlassMat.userData.noDedupe = true;
  greenGlassMat.userData.baseEmissive = 0.16;
  hilltopWarmMats.push(greenGlassMat);
  const greenGlass = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.56, 1.08), greenGlassMat);
  greenGlass.position.set(-0.46, 1.48, -0.22);
  const greenRidge = new THREE.Mesh(colorizeGeo(new THREE.BoxGeometry(1.62, 0.1, 0.18), 0x9bd6be), cliffVCMatte);
  greenRidge.position.set(-0.46, 1.84, -0.22);
  greenRidge.receiveShadow = true;
  const cropMat = mat(0x57b868, 0.72, 0.02, { emissive: 0x3b8f4c, emissiveIntensity: 0.08 });
  const cropBed = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.16, 0.72), cropMat);
  cropBed.position.set(-0.46, 1.32, -0.22);
  houseStatic.add(greenFrame, greenRidge, cropBed);
  houseEmissive.add(greenGlass);

  // Rooftop Tilted Solar Panel Array
  const pvCellMat = new THREE.MeshStandardMaterial({
    color: 0x455c75,
    emissive: 0x3c5875,
    emissiveIntensity: 0.12,
    roughness: 0.36,
    metalness: 0.32,
  });
  for (let p = 0; p < 2; p++) {
    const panel = new THREE.Group();
    panel.position.set(0.72, 1.24, -0.45 + p * 0.68);
    panel.rotation.x = 0.28;
    const frame = new THREE.Mesh(colorizeGeo(new THREE.BoxGeometry(0.78, 0.05, 0.52), 0xdde5ec), cliffVCMetal);
    frame.receiveShadow = true;
    const cell = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.058, 0.44), pvCellMat);
    panel.add(frame, cell);
    houseStatic.add(panel);
  }

  const houseSnow1 = new THREE.Mesh(new THREE.BoxGeometry(2.92, 0.1, 2.02), snowMat);
  houseSnow1.position.set(0, 1.18, 0);
  const houseSnow2 = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.12, 1.22), snowMat);
  houseSnow2.position.set(-0.46, 1.88, -0.22);
  houseSnowSub.add(houseSnow1, houseSnow2);

  // 360° Matte Brushed-Mint / Pewter Perimeter Security Fence Ring
  const fenceGlowMat = new THREE.MeshStandardMaterial({
    color: 0xb8d8ce,
    emissive: 0x67c9a6,
    emissiveIntensity: 0.18,
    roughness: 0.42,
    metalness: 0.22,
  });
  fenceGlowMat.userData.noDedupe = true;
  fenceGlowMat.userData.baseEmissive = 0.18;
  hilltopFenceMats.push(fenceGlowMat);

  const fx = 2.25;
  const fz = 2.08;
  const fencePosts: [number, number][] = [
    [-fx, -fz],
    [-0.75, -fz],
    [0.75, -fz],
    [fx, -fz],
    [fx, -0.7],
    [fx, 0.7],
    [fx, fz],
    [-fx, -0.7],
    [-fx, 0.7],
    [-fx, fz],
    [-0.75, fz],
    [0.55, fz],
  ];
  for (const [px, pz] of fencePosts) {
    const post = new THREE.Mesh(colorizeGeo(new THREE.CylinderGeometry(0.035, 0.04, 0.7, 6), 0x8c96a0), cliffVCMetal);
    post.position.set(px, 0.45, pz);
    post.receiveShadow = true;
    const ins = new THREE.Mesh(new THREE.SphereGeometry(0.06, 6, 5), fenceGlowMat);
    ins.position.set(px, 0.82, pz);
    summitStatic.add(post);
    hilltopEmissiveGroup.add(ins);
  }

  for (const wy of [0.56, 0.78]) {
    const northWire = new THREE.Mesh(new THREE.BoxGeometry(fx * 2, 0.035, 0.035), fenceGlowMat);
    northWire.position.set(0, wy, -fz);
    const westWire = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.035, fz * 2), fenceGlowMat);
    westWire.position.set(-fx, wy, 0);
    const eastWire = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.035, fz * 2), fenceGlowMat);
    eastWire.position.set(fx, wy, 0);
    const southLeftWire = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.035, 0.035), fenceGlowMat);
    southLeftWire.position.set(-0.85, wy, fz);
    hilltopEmissiveGroup.add(northWire, westWire, eastWire, southLeftWire);
  }

  const pulseMat = new THREE.MeshStandardMaterial({
    color: 0xf2fcf8,
    emissive: 0x9ef0d2,
    emissiveIntensity: 0.45,
    roughness: 0.3,
  });
  pulseMat.userData.noDedupe = true;
  pulseMat.userData.baseEmissive = 0.45;
  hilltopFenceMats.push(pulseMat);
  for (let i = 0; i < 2; i++) {
    const orb = new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 6), pulseMat);
    orb.position.set(-fx, 0.78, -fz);
    orb.userData.noMerge = true;
    summitDynamic.add(orb);
    hilltopFencePulses.push({ mesh: orb, t: i * 0.5 });
  }

  // Mini Hilltop Guard Watchtower + Soft Sweeping Searchlight Cone
  const towerStatic = new THREE.Group();
  towerStatic.position.set(1.92, 0.1, 1.62);
  summitStatic.add(towerStatic);

  const towerEmissive = new THREE.Group();
  towerEmissive.position.set(1.92, 0.1, 1.62);
  hilltopEmissiveGroup.add(towerEmissive);

  for (const lx of [-0.22, 0.22]) {
    for (const lz of [-0.22, 0.22]) {
      const leg = new THREE.Mesh(colorizeGeo(new THREE.CylinderGeometry(0.025, 0.035, 1.38, 6), 0x9e744c), cliffVCMatte);
      leg.position.set(lx, 0.69, lz);
      leg.receiveShadow = true;
      towerStatic.add(leg);
    }
  }
  const booth = new THREE.Mesh(colorizeGeo(optimizeRoundedBox(0.68, 0.52, 0.68, 1, 0.04), 0xc4905a), cliffVCMatte);
  booth.position.y = 1.56;
  booth.receiveShadow = true;
  const boothRoof = new THREE.Mesh(colorizeGeo(new THREE.BoxGeometry(0.8, 0.1, 0.8), 0x6c7a88), cliffVCMetal);
  boothRoof.position.y = 1.86;
  boothRoof.receiveShadow = true;
  const boothGlow = new THREE.Mesh(new THREE.BoxGeometry(0.71, 0.18, 0.71), warmWindowMat);
  boothGlow.position.y = 1.58;
  towerStatic.add(booth, boothRoof);
  towerEmissive.add(boothGlow);

  mergeStaticSubtree(hilltopEmissiveGroup, { convertToLambert: false });
  hilltopEmissiveGroup.userData.noMerge = true;

  const hilltopSearchlightPivot = new THREE.Group();
  hilltopSearchlightPivot.position.set(1.92 + 0.18, 0.1 + 1.46, 1.62 + 0.22);
  hilltopSearchlightPivot.userData.noMerge = true;
  summitDynamic.add(hilltopSearchlightPivot);

  const headGroup = new THREE.Group();
  headGroup.rotation.order = 'YXZ';
  headGroup.rotation.y = 0.55;
  headGroup.rotation.x = 0.58;
  hilltopSearchlightPivot.add(headGroup);

  const lampHousing = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 0.22, 8), roofTrim);
  lampHousing.rotation.x = Math.PI / 2;
  const lampLens = new THREE.Mesh(
    new THREE.SphereGeometry(0.1, 8, 6),
    new THREE.MeshStandardMaterial({
      color: 0xfff8e2,
      emissive: 0xffd373,
      emissiveIntensity: 0.65,
      roughness: 0.25,
    })
  );
  lampLens.position.set(0, 0, 0.11);
  headGroup.add(lampHousing, lampLens);

  const beamAlphaTex = getHilltopBeamAlphaTexture();
  const coneLen = 4.8;
  const coneGeo = new THREE.ConeGeometry(1.12, coneLen, 16, 1, true);
  coneGeo.translate(0, -coneLen / 2, 0);
  coneGeo.rotateX(-Math.PI / 2);
  const hilltopSearchlightConeMat = new THREE.MeshBasicMaterial({
    color: 0xffe7a8,
    alphaMap: beamAlphaTex,
    transparent: true,
    opacity: 0.08,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.FrontSide,
  });
  hilltopSearchlightConeMat.userData.noDedupe = true;
  const coneMesh = new THREE.Mesh(coneGeo, hilltopSearchlightConeMat);
  coneMesh.position.set(0, 0, 0.11);
  headGroup.add(coneMesh);

  // Batch ALL static cliff granite, switchback road, pines & hilltop static structure
  mergeStaticSubtree(staticCliffGroup, { convertToLambert: true });

  // Batch ALL blizzard snow-cap meshes into 1 single draw call, hidden until blizzard
  mergeStaticSubtree(cliffSnowGroup, { convertToLambert: true });
  cliffSnowGroup.userData.noMerge = true;
  cliffSnowGroup.visible = false;

  return {
    cliffSnowGroup,
    hilltopWarmMats,
    hilltopFenceMats,
    hilltopSearchlightPivot,
    hilltopSearchlightConeMat,
    hilltopFencePulses,
  };
}
